import type {
  CommandAction,
  ConnectionState,
  ISODateTime,
  MachineStatus,
  MachineTelemetryEvent,
  RobotTelemetryEvent,
  StationId,
} from "./contract.js";
import { dismissNotification, notify, type NotificationLevel } from "./notify.js";

/**
 * Safe State: a página para de aceitar comandos que movem a planta enquanto não há certeza do estado dela.
 *
 * Entra quando: não há conexão com o broker (desconectado, conectando, token recusado), a telemetria
 * congelou (STALE), ou alguma estação reporta condição insegura (EMERGENCY, SAFETY_FAULT, ALARM, UNKNOWN,
 * OFFLINE, emergência ativa ou intertravamento aberto), ou o robô está em FAULT.
 *
 * Sai só quando: a conexão está aberta, chegou telemetria válida depois da (re)conexão, nenhuma estação está
 * insegura, e isso se manteve por `settleMs` (padrão 1 s).
 *
 * Quem calcula é o cliente do broker (`connectBroker`), no App Shell. O estado fica num global da página,
 * então qualquer cópia do pacote (de qualquer módulo) lê o mesmo valor com `getSafeState`.
 */

export type SafeReasonCode =
  | "NO_BROKER"
  | "CONNECTING"
  | "DISCONNECTED"
  | "AUTH"
  | "STALE"
  | "AWAITING_TELEMETRY"
  | "STATION_UNSAFE"
  | "ROBOT_FAULT";

export interface SafeReason {
  code: SafeReasonCode;
  /** Texto para o operador. */
  message: string;
  station?: StationId;
}

export interface SafeState {
  /** true: comandos que movem a planta são recusados. */
  active: boolean;
  reasons: readonly SafeReason[];
  /** true: os valores na tela podem estar desatualizados (sem conexão ou telemetria congelada). Marque-os. */
  stale: boolean;
  /** Quando o Safe State começou (ausente se inativo). */
  since?: ISODateTime;
  /** Com `stale`: horário da última telemetria recebida antes de os dados congelarem. */
  frozenAt?: ISODateTime;
}

/** Comandos que levam a planta a um estado seguro: aceitos em Safe State quando há conexão. */
export const SAFE_ACTIONS: ReadonlySet<CommandAction> = new Set(["STOP", "EMERGENCY_STOP", "RESET", "ROBOT_PAUSE"]);

/** Motivos em que o comando não chega (ou não tem quem responda): tudo é recusado. */
const NO_DELIVERY: ReadonlySet<SafeReasonCode> = new Set(["NO_BROKER", "CONNECTING", "DISCONNECTED", "AUTH", "STALE"]);

const KEY = "__smart40SafeState__";
export const SAFE_STATE_EVENT = "smart40-safe-state";

const NO_BROKER: SafeState = Object.freeze({
  active: true,
  stale: true,
  reasons: Object.freeze([{ code: "NO_BROKER", message: "A página não está conectada ao broker" }]),
}) as SafeState;

type Store = { [KEY]?: SafeState };

/** Estado atual. O mesmo objeto é devolvido enquanto nada muda (serve para `useSyncExternalStore`). */
export function getSafeState(): SafeState {
  return (globalThis as Store)[KEY] ?? NO_BROKER;
}

/** Avisa a cada mudança do Safe State. Retorna a função que cancela. */
export function onSafeStateChange(listener: (state: SafeState) => void): () => void {
  const handler = () => listener(getSafeState());
  window.addEventListener(SAFE_STATE_EVENT, handler);
  return () => window.removeEventListener(SAFE_STATE_EVENT, handler);
}

/**
 * Por que um comando deve ser recusado agora, ou `null` se pode seguir.
 * Em Safe State com conexão, só passam os comandos de `SAFE_ACTIONS`.
 */
export function commandBlockReason(action: CommandAction, state: SafeState = getSafeState()): string | null {
  if (!state.active) return null;
  const noDelivery = state.reasons.find((reason) => NO_DELIVERY.has(reason.code));
  if (noDelivery) return `Safe State: ${noDelivery.message}`;
  if (SAFE_ACTIONS.has(action)) return null;
  return `Safe State: ${state.reasons.map((reason) => reason.message).join("; ")}`;
}

function publish(state: SafeState) {
  (globalThis as Store)[KEY] = state;
  window.dispatchEvent(new CustomEvent(SAFE_STATE_EVENT));
}

const STATUS_TEXT: Partial<Record<MachineStatus, [text: string, level: NotificationLevel]>> = {
  EMERGENCY: ["em emergência", "alarm"],
  SAFETY_FAULT: ["com falha de segurança", "alarm"],
  ALARM: ["em alarme", "error"],
  UNKNOWN: ["em estado desconhecido", "warning"],
  OFFLINE: ["sem comunicação com o CLP", "warning"],
};

const STATION_NAME: Record<StationId, string> = {
  estoque: "Estoque",
  processo: "Processo",
  montagem: "Montagem",
  expedicao: "Expedição",
};

type Notice = { level: NotificationLevel; title: string; message: string };

/** @internal Usado pelo `connectBroker`. */
export interface SafeStateMonitor {
  connection(state: ConnectionState): void;
  authFailed(message: string): void;
  telemetry(event: MachineTelemetryEvent | RobotTelemetryEvent): void;
  /** Reavalia (o prazo de `settleMs` depende do relógio). */
  tick(): void;
  dispose(): void;
}

/** @internal */
export function createSafeStateMonitor(settleMs = 1000): SafeStateMonitor {
  let connection: ConnectionState = "DISCONNECTED";
  let everConnected = false;
  let auth: string | undefined;
  const stations = new Map<StationId, MachineTelemetryEvent["data"]>();
  let robotFault = false;
  let firstTelemetryMs = 0;
  let lastTelemetryAt: ISODateTime | undefined;
  let current = getSafeState();
  let notices = new Map<string, Notice>();

  const evaluate = () => {
    const reasons: SafeReason[] = [];
    const next = new Map<string, Notice>();

    if (auth) {
      reasons.push({ code: "AUTH", message: auth });
      next.set("auth", { level: "alarm", title: "Broker recusou a conexão", message: auth });
    } else if (connection === "DISCONNECTED" || (connection === "CONNECTING" && everConnected)) {
      const code = connection === "DISCONNECTED" ? "DISCONNECTED" : "CONNECTING";
      reasons.push({ code, message: "Sem conexão com o broker" });
      next.set("connection", {
        level: "error",
        title: "Sem conexão com o broker",
        message: "Comandos bloqueados. Reconectando automaticamente; os dados na tela estão desatualizados.",
      });
    } else if (connection === "CONNECTING") {
      reasons.push({ code: "CONNECTING", message: "Conectando ao broker" });
    } else if (connection === "STALE") {
      reasons.push({ code: "STALE", message: "Telemetria congelada" });
      next.set("stale", {
        level: "warning",
        title: "Dados congelados",
        message: "Conectado ao broker, mas sem telemetria há mais de 3 s. Os valores na tela estão desatualizados.",
      });
    } else {
      for (const [station, data] of stations) {
        const problems: string[] = [];
        let level: NotificationLevel = "warning";
        const status = STATUS_TEXT[data.status];
        if (status) {
          problems.push(status[0]);
          level = status[1];
        }
        if (data.emergencyActive && data.status !== "EMERGENCY") {
          problems.push("com emergência acionada");
          level = "alarm";
        }
        if (!data.safetyInterlockOk) {
          problems.push("com intertravamento de segurança aberto");
          level = "alarm";
        }
        if (problems.length === 0) continue;
        const alarms = data.alarmCodes.length ? ` (${data.alarmCodes.join(", ")})` : "";
        const message = `${STATION_NAME[station]} ${problems.join(", ")}${alarms}`;
        reasons.push({ code: "STATION_UNSAFE", message, station });
        next.set(`station:${station}`, { level, title: `${STATION_NAME[station]}: condição insegura`, message });
      }
      if (robotFault) {
        reasons.push({ code: "ROBOT_FAULT", message: "Robô em falha (FAULT)" });
        next.set("robot", { level: "alarm", title: "Robô em falha", message: "O programa do robô está em FAULT." });
      }
      if (reasons.length === 0 && (stations.size === 0 || Date.now() - firstTelemetryMs < settleMs)) {
        reasons.push({ code: "AWAITING_TELEMETRY", message: "Aguardando telemetria válida" });
      }
    }

    // Notificações: uma por condição, persistente enquanto a condição durar.
    for (const id of notices.keys()) if (!next.has(id)) dismissNotification(`safe-state:${id}`);
    for (const [id, notice] of next) {
      const before = notices.get(id);
      if (before && before.message === notice.message && before.level === notice.level) continue;
      notify({ id: `safe-state:${id}`, ...notice, persistent: true, source: "shell" });
    }
    notices = next;

    const active = reasons.length > 0;
    const stale = connection !== "CONNECTED" || !!auth;
    const sameReasons = JSON.stringify(reasons) === JSON.stringify(current.reasons);
    if (sameReasons && active === current.active && stale === current.stale) return;
    const frozenAt = stale ? (current.stale ? current.frozenAt : lastTelemetryAt) : undefined;
    const since = active ? (current.active && current.since ? current.since : new Date().toISOString()) : undefined;
    current = Object.freeze({
      active,
      stale,
      reasons: Object.freeze(reasons),
      ...(since ? { since } : {}),
      ...(frozenAt ? { frozenAt } : {}),
    });
    publish(current);
  };

  return {
    connection(state) {
      connection = state;
      if (state === "CONNECTED") {
        everConnected = true;
        auth = undefined;
      } else {
        // Sem dados confiáveis: exige telemetria nova depois de reconectar.
        stations.clear();
        robotFault = false;
        firstTelemetryMs = 0;
      }
      evaluate();
    },
    authFailed(message) {
      auth = message;
      evaluate();
    },
    telemetry(event) {
      lastTelemetryAt = event.timestamp;
      if (event.type === "machine.telemetry") {
        stations.set(event.data.station, event.data);
        if (!firstTelemetryMs) firstTelemetryMs = Date.now();
      } else {
        robotFault = event.data.programStatus === "FAULT";
      }
      evaluate();
    },
    tick: evaluate,
    dispose() {
      for (const id of notices.keys()) dismissNotification(`safe-state:${id}`);
      notices.clear();
      current = NO_BROKER;
      publish(NO_BROKER);
    },
  };
}
