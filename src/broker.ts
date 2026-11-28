import { EVENT_TYPES, createEvent, emit, on, type Smart40EventType } from "./bus.js";
import { SCHEMA_VERSION, type ConnectionState, type Smart40Event } from "./contract.js";

/**
 * Cliente WebSocket do broker: a única conexão da página com a planta.
 * Quem chama é o App Shell, uma vez; os módulos só usam `on` e `emit`.
 *
 * - Reconecta com backoff exponencial (1s, 2s, 4s... até `maxBackoffMs`).
 * - Repassa ao bus (`emit`) a telemetria e os `command.ack` que chegam do broker.
 * - Envia ao broker os `command.requested` emitidos pelos módulos.
 * - Publica `connection.state`: CONNECTING, CONNECTED, DISCONNECTED e STALE (conexão aberta, mas sem
 *   telemetria há mais de `staleAfterMs`).
 */

export interface BrokerOptions {
  /** Sem telemetria por este tempo com a conexão aberta, o estado vira STALE. Padrão: 3000 ms (6 ciclos de 500 ms). */
  staleAfterMs?: number;
  /** Teto do backoff de reconexão. Padrão: 15000 ms. */
  maxBackoffMs?: number;
}

export interface BrokerConnection {
  /** Estado atual da conexão. */
  readonly state: ConnectionState;
  /** Fecha a conexão e para de reconectar. */
  close(): void;
}

/** Eventos que o broker pode entregar ao bus. command.requested e connection.state são da página, nunca do broker. */
const INBOUND: ReadonlySet<Smart40EventType> = new Set(
  EVENT_TYPES.filter((type) => type !== "command.requested" && type !== "connection.state"),
);
const TELEMETRY: ReadonlySet<Smart40EventType> = new Set([
  "machine.telemetry",
  "robot.telemetry",
  "traceability.piece-scanned",
  "expedition.metrics",
]);

/** Fechamentos do broker em que reconectar não resolve. */
const NO_RETRY: Record<number, string> = {
  4001: "token inválido",
  4002: "outra conexão com o mesmo token assumiu o lugar desta",
};

let active: BrokerConnection | null = null;

/** Converte a mensagem recebida em evento do contrato, ou null se ela não for um. */
function parse(raw: unknown): Smart40Event | null {
  if (typeof raw !== "string") return null;
  let msg: unknown;
  try {
    msg = JSON.parse(raw);
  } catch {
    return null;
  }
  if (typeof msg !== "object" || msg === null) return null;
  const event = msg as Partial<Smart40Event> & { tipo?: unknown; mensagem?: unknown };
  if (event.tipo === "erro") {
    console.warn("[smart40] broker:", event.mensagem);
    return null;
  }
  if (!INBOUND.has(event.type as Smart40EventType) || typeof event.data !== "object" || event.data === null) return null;
  if (event.schemaVersion !== SCHEMA_VERSION) {
    console.warn(`[smart40] evento ${event.type} com schemaVersion ${event.schemaVersion}; esperado ${SCHEMA_VERSION}`);
    return null;
  }
  return event as Smart40Event;
}

/**
 * Conecta ao broker. Chame uma vez, no App Shell. Uma nova chamada fecha a conexão anterior.
 * @param url URL do broker com o token, ex.: `wss://smart40-broker.onrender.com?token=unidade1-grupo1`
 */
export function connectBroker(url: string, options: BrokerOptions = {}): BrokerConnection {
  const { staleAfterMs = 3000, maxBackoffMs = 15000 } = options;
  if (active) {
    console.warn("[smart40] connectBroker chamado de novo: a conexão anterior foi fechada");
    active.close();
  }

  let socket: WebSocket | null = null;
  let state: ConnectionState = "DISCONNECTED";
  let attempts = 0;
  let closed = false;
  let lastTelemetryAt: string | undefined;
  let lastTelemetryMs = 0;
  let retryTimer: ReturnType<typeof setTimeout> | undefined;

  const setState = (next: ConnectionState) => {
    if (next === state) return;
    state = next;
    emit(createEvent("connection.state", lastTelemetryAt ? { state, lastTelemetryAt } : { state }, "gateway"));
  };

  const open = () => {
    setState("CONNECTING");
    const ws = new WebSocket(url);
    socket = ws;

    ws.onopen = () => {
      attempts = 0;
      lastTelemetryMs = Date.now(); // conta o prazo do STALE a partir da abertura
      setState("CONNECTED");
    };

    ws.onmessage = (message) => {
      const event = parse(message.data);
      if (!event) return;
      if (TELEMETRY.has(event.type)) {
        lastTelemetryMs = Date.now();
        lastTelemetryAt = event.timestamp;
        if (state === "STALE") setState("CONNECTED");
      }
      emit(event);
    };

    ws.onclose = (close) => {
      if (socket !== ws || closed) return;
      socket = null;
      setState("DISCONNECTED");
      const reason = NO_RETRY[close.code];
      if (reason) {
        console.error(`[smart40] broker fechou a conexão (${close.code}): ${reason}. Sem nova tentativa.`);
        return;
      }
      const wait = Math.min(1000 * 2 ** attempts, maxBackoffMs);
      attempts += 1;
      retryTimer = setTimeout(open, wait);
    };
  };

  // Telemetria congelada: conexão aberta, mas nada chegando.
  const staleTimer = setInterval(() => {
    if (state === "CONNECTED" && Date.now() - lastTelemetryMs > staleAfterMs) setState("STALE");
  }, 1000);

  // Comandos dos módulos vão para o broker; sem conexão, a resposta é REJECTED na hora.
  const offCommands = on("command.requested", (event) => {
    if (socket?.readyState === WebSocket.OPEN) {
      socket.send(JSON.stringify(event));
      return;
    }
    emit(
      createEvent(
        "command.ack",
        { commandId: event.data.commandId, result: "REJECTED", message: "Sem conexão com o broker" },
        "gateway",
      ),
    );
  });

  const connection: BrokerConnection = {
    get state() {
      return state;
    },
    close() {
      if (closed) return;
      closed = true;
      clearTimeout(retryTimer);
      clearInterval(staleTimer);
      offCommands();
      socket?.close();
      socket = null;
      setState("DISCONNECTED");
      if (active === connection) active = null;
    },
  };
  active = connection;
  open();
  return connection;
}
