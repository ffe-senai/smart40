import { EVENT_TYPES, createEvent, emit, on, type Smart40EventType } from "./bus.js";
import { SCHEMA_VERSION, type ConnectionState, type Smart40Event } from "./contract.js";
import { notify } from "./notify.js";
import { commandBlockReason, createSafeStateMonitor } from "./safe-state.js";
import { createSimulatedAgentSocket, isSimulatedAgentRunning, onSimulatedAgentChange, type BrokerSocket } from "./simulator.js";
import { validateEvent } from "./validate.js";

/**
 * Cliente WebSocket do broker: a única conexão da página com a planta.
 * Quem chama é o App Shell, uma vez; os módulos só usam `on` e `emit`.
 *
 * - Reconecta com backoff exponencial (1s, 2s, 4s... até `maxBackoffMs`).
 * - Valida os eventos que chegam do broker (`validateEvent`); os inválidos são descartados e logados.
 * - Repassa ao bus (`emit`) a telemetria e os `command.ack` válidos.
 * - Envia ao broker os `command.requested` emitidos pelos módulos, exceto os bloqueados pelo Safe State
 *   (`commandBlockReason`), que recebem `command.ack` REJECTED com o motivo.
 * - Calcula o Safe State (`getSafeState`) e publica as notificações dele (`notify`).
 * - Mensagens `{ tipo: "erro" }` do broker viram notificação.
 * - Publica `connection.state`: CONNECTING, CONNECTED, DISCONNECTED e STALE (conexão aberta, mas sem
 *   telemetria há mais de `staleAfterMs`).
 * - Com o agente simulado ligado (`startSimulatedAgent`), troca o broker por ele; ao desligar, volta ao broker.
 */

export interface BrokerOptions {
  /** Sem telemetria por este tempo com a conexão aberta, o estado vira STALE. Padrão: 3000 ms (6 ciclos de 500 ms). */
  staleAfterMs?: number;
  /** Teto do backoff de reconexão. Padrão: 15000 ms. */
  maxBackoffMs?: number;
  /** Tempo com telemetria boa antes de sair do Safe State. Padrão: 1000 ms. */
  settleMs?: number;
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

/** `WebSocket.OPEN`, sem depender do global (o agente simulado também usa). */
const OPEN = 1;

/** Descartes por tipo, para não inundar o console quando um publicador manda tudo errado. */
const dropped = new Map<string, number>();
function drop(kind: string, detail: string) {
  const count = (dropped.get(kind) ?? 0) + 1;
  dropped.set(kind, count);
  if (count === 1 || count % 100 === 0) console.warn(`[smart40] descartado (${kind}, ${count}x): ${detail}`);
}

/** Converte a mensagem recebida em evento do contrato, ou null se ela não for um válido. */
function parse(raw: unknown): Smart40Event | null {
  if (typeof raw !== "string") return null;
  let msg: unknown;
  try {
    msg = JSON.parse(raw);
  } catch {
    drop("JSON", raw.slice(0, 120));
    return null;
  }
  if (typeof msg !== "object" || msg === null) return null;
  const event = msg as Partial<Smart40Event> & { tipo?: unknown; mensagem?: unknown };
  if (event.tipo === "erro") {
    console.warn("[smart40] broker:", event.mensagem);
    notify({ level: "warning", title: "Erro do broker", message: String(event.mensagem), source: "shell" });
    return null;
  }
  if (!INBOUND.has(event.type as Smart40EventType)) {
    drop(String(event.type), "tipo fora do contrato");
    return null;
  }
  if (event.schemaVersion !== SCHEMA_VERSION) {
    drop(String(event.type), `schemaVersion ${event.schemaVersion}; esperado ${SCHEMA_VERSION}`);
    return null;
  }
  const problem = validateEvent(event as Smart40Event);
  if (problem) {
    drop(String(event.type), problem);
    return null;
  }
  return event as Smart40Event;
}

/**
 * Conecta ao broker. Chame uma vez, no App Shell. Uma nova chamada fecha a conexão anterior.
 * @param url URL do broker com o token, ex.: `wss://smart40-broker.onrender.com?token=unidade1-grupo1`.
 *   `null`: sem broker, só o agente simulado; com ele desligado, a conexão fica DISCONNECTED.
 */
export function connectBroker(url: string | null, options: BrokerOptions = {}): BrokerConnection {
  const { staleAfterMs = 3000, maxBackoffMs = 15000, settleMs = 1000 } = options;
  if (active) {
    console.warn("[smart40] connectBroker chamado de novo: a conexão anterior foi fechada");
    active.close();
  }

  let socket: BrokerSocket | null = null;
  let state: ConnectionState = "DISCONNECTED";
  let attempts = 0;
  let closed = false;
  let lastTelemetryAt: string | undefined;
  let lastTelemetryMs = 0;
  let retryTimer: ReturnType<typeof setTimeout> | undefined;
  const safety = createSafeStateMonitor(settleMs);

  const setState = (next: ConnectionState) => {
    if (next === state) return;
    state = next;
    safety.connection(state);
    emit(createEvent("connection.state", lastTelemetryAt ? { state, lastTelemetryAt } : { state }, "gateway"));
  };

  /** `quiet`: troca para o agente simulado, que abre na hora; sem passar por CONNECTING (nem pelo aviso dele). */
  const open = (quiet = false) => {
    const simulated = isSimulatedAgentRunning();
    if (!simulated && !url) {
      setState("DISCONNECTED");
      return;
    }
    if (!quiet) setState("CONNECTING");
    const ws: BrokerSocket = simulated ? createSimulatedAgentSocket() : (new WebSocket(url!) as unknown as BrokerSocket);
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
        if (event.type === "machine.telemetry" || event.type === "robot.telemetry") safety.telemetry(event);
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
        safety.authFailed(`Broker fechou a conexão (${close.code}): ${reason}. Recarregue a página para tentar de novo.`);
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
    safety.tick();
  }, 1000);

  // Comandos dos módulos vão para o broker; bloqueados pelo Safe State ou sem conexão, a resposta é REJECTED na hora.
  const offCommands = on("command.requested", (event) => {
    if (event.source === "gateway") return; // nunca reenviar o que veio de fora
    const blocked =
      socket?.readyState === OPEN ? commandBlockReason(event.data.action) : "Sem conexão com o broker";
    if (!blocked) {
      socket!.send(JSON.stringify(event));
      return;
    }
    emit(
      createEvent("command.ack", { commandId: event.data.commandId, result: "REJECTED", message: blocked }, "gateway"),
    );
  });

  // Agente simulado ligou ou desligou: troca a conexão na hora, sem backoff.
  const offSimulated = onSimulatedAgentChange((running) => {
    if (closed) return;
    clearTimeout(retryTimer);
    attempts = 0;
    const previous = socket;
    socket = null; // o onclose da anterior é ignorado
    previous?.close();
    open(running);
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
      offSimulated();
      socket?.close();
      socket = null;
      setState("DISCONNECTED");
      safety.dispose();
      if (active === connection) active = null;
    },
  };
  active = connection;
  open();
  return connection;
}
