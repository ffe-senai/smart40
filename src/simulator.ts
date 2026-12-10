import { createEvent } from "./bus.js";
import {
  STATIONS,
  type CommandAckEvent,
  type CommandRequestedEvent,
  type MachineStatus,
  type MachineTelemetryEvent,
  type RobotTelemetryEvent,
  type StationId,
} from "./contract.js";

/**
 * Agente simulado: a bancada sem a bancada.
 *
 * As mesmas peças servem ao agente local (Node, `SIMULAR=true`) e ao navegador (botão "Iniciar agente"
 * do Dev Tools): o CLP simulado, a tradução das leituras em eventos do contrato e as escritas de cada
 * comando. No navegador, o agente roda só na aba que o iniciou e entra no lugar do broker no
 * `connectBroker`, então o indicador de conexão, os dados congelados e o Safe State funcionam igual.
 */

/** Leitura de um CLP: variável → valor. */
export type PlcValues = Record<string, unknown>;

/** Variáveis de cada estação da bancada N2 (os endereços ficam no agente local). */
export const STATION_VARIABLES: Readonly<Record<StationId, readonly string[]>> = {
  estoque: ["statusOk", "emergencia", "motorEsteira", "magazine"],
  processo: ["statusOk", "emergencia", "magazine"],
  montagem: ["statusOk", "emergencia", "magazine", "garraFechada", "robotX", "robotY", "robotZ"],
  expedicao: ["statusOk", "emergencia", "magazine"],
};

/** CLP simulado: os valores variam com o tempo e as escritas mudam o estado. */
export class SimulatedPlc {
  connected = false;
  readonly #variables: readonly string[];
  readonly #start = Date.now();
  readonly #state: PlcValues = { statusOk: true, emergencia: false, motorEsteira: true, magazine: 8, garraFechada: false };

  constructor(variables: readonly string[]) {
    this.#variables = variables;
  }

  connect(): boolean {
    this.connected = true;
    return true;
  }

  /** Leitura atual, ou null se desconectado. */
  read(): PlcValues | null {
    if (!this.connected) return null;
    const t = (Date.now() - this.#start) / 1000;
    const s = this.#state;
    // Pausas ocasionais e, raramente, uma emergência que só sai com RESET.
    if (!s.emergencia && Math.random() < 0.01) s.statusOk = !s.statusOk;
    if (!s.emergencia && Math.random() < 0.001) s.emergencia = true;
    s.motorEsteira = s.statusOk === true && s.emergencia !== true;
    if (s.motorEsteira && Math.random() < 0.05) s.magazine = ((s.magazine as number) + 1) % 16;
    s.garraFechada = Math.floor(t / 3) % 2 === 1;

    const values: PlcValues = {
      ...s,
      robotX: Math.round(400 + 150 * Math.cos(t / 2)),
      robotY: Math.round(150 * Math.sin(t / 2)),
      robotZ: Math.round(300 + 50 * Math.sin(t)),
    };
    return Object.fromEntries(this.#variables.map((name) => [name, values[name]]));
  }

  /** Escreve uma variável. false se desconectado ou se a variável não existe nesta estação. */
  write(name: string, value: unknown): boolean {
    if (!this.connected || !this.#variables.includes(name)) return false;
    this.#state[name] = value;
    return true;
  }

  disconnect(): void {
    this.connected = false;
  }
}

/** Status da estação a partir da leitura do CLP (null: o CLP não respondeu). */
export function stationStatus(values: PlcValues | null): MachineStatus {
  if (!values) return "OFFLINE";
  if (values.emergencia === true) return "EMERGENCY";
  if (values.statusOk === true) return "RUNNING";
  return "IDLE";
}

/**
 * Telemetria de uma estação. O CLP não informa modo nem intertravamento: `mode` vai como MANUAL e
 * `safetyInterlockOk` é o inverso da emergência, até existirem variáveis para isso.
 */
export function stationTelemetry(station: StationId, values: PlcValues | null): MachineTelemetryEvent {
  const emergency = values?.emergencia === true;
  return createEvent(
    "machine.telemetry",
    {
      station,
      status: stationStatus(values),
      mode: "MANUAL",
      emergencyActive: emergency,
      safetyInterlockOk: values ? !emergency : false,
      alarmCodes: [],
    },
    "gateway",
  );
}

/** Telemetria do robô, a partir do CLP da montagem: só posição e garra; o resto vai zerado/UNKNOWN. */
export function robotTelemetry(values: PlcValues): RobotTelemetryEvent {
  const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : 0);
  return createEvent(
    "robot.telemetry",
    {
      jointAnglesDeg: [0, 0, 0, 0, 0, 0],
      cartesianMm: { x: num(values.robotX), y: num(values.robotY), z: num(values.robotZ) },
      gripper: values.garraFechada === true ? "CLOSED" : values.garraFechada === false ? "OPEN" : "UNKNOWN",
      speedPercent: 0,
      programStatus: "UNKNOWN",
    },
    "gateway",
  );
}

/** Ações que o agente sabe executar no CLP: variável e valor escritos. */
export const COMMAND_WRITES = {
  START: { variable: "statusOk", value: true },
  STOP: { variable: "statusOk", value: false },
  RESET: { variable: "emergencia", value: false },
  EMERGENCY_STOP: { variable: "emergencia", value: true },
} as const;

/** Estações que o comando atinge: EMERGENCY_STOP vale para todas; os demais, só a `station` informada. */
export function commandStations(event: CommandRequestedEvent): readonly StationId[] | null {
  if (event.data.action === "EMERGENCY_STOP") return STATIONS;
  return event.data.station && STATIONS.includes(event.data.station) ? [event.data.station] : null;
}

const ack = (commandId: string, result: CommandAckEvent["data"]["result"], message: string) =>
  createEvent("command.ack", { commandId, result, message }, "gateway");

/**
 * Resposta do agente simulado a um comando. `simulation: true` só confirma (SIMULATED);
 * `simulation: false` escreve nos CLPs simulados (ACCEPTED), sem nunca tocar a planta.
 */
export function simulateCommand(event: CommandRequestedEvent, plcs: Record<StationId, SimulatedPlc>): CommandAckEvent {
  const { commandId, action, simulation } = event.data;
  const write = COMMAND_WRITES[action as keyof typeof COMMAND_WRITES];
  if (!write) return ack(commandId, "REJECTED", `Ação não suportada pelo agente: ${action}`);
  const stations = commandStations(event);
  if (!stations) return ack(commandId, "REJECTED", "Informe a estação (station) do comando");
  const target = stations.join(", ");
  if (simulation !== false) return ack(commandId, "SIMULATED", `${action} em ${target} simulado (simulation: true)`);
  for (const station of stations) plcs[station].write(write.variable, write.value);
  return ack(commandId, "ACCEPTED", `${action} executado em ${target} (agente simulado)`);
}

/* ------------------------------------------------------------------------------------------------
   Agente simulado no navegador
   ------------------------------------------------------------------------------------------------ */

/** O mínimo de um WebSocket que o `connectBroker` usa. */
export interface BrokerSocket {
  readonly readyState: number;
  onopen: ((event: unknown) => void) | null;
  onmessage: ((event: { data: unknown }) => void) | null;
  onclose: ((event: { code: number; reason: string }) => void) | null;
  send(data: string): void;
  close(): void;
}

/**
 * Conexão falsa com o broker: por trás dela, o agente simulado publica a telemetria das quatro
 * estações e do robô a cada `intervalMs` e responde os comandos, como o broker entregaria.
 */
export function createSimulatedAgentSocket(intervalMs = 500): BrokerSocket {
  const plcs = Object.fromEntries(STATIONS.map((s) => [s, new SimulatedPlc(STATION_VARIABLES[s])])) as Record<
    StationId,
    SimulatedPlc
  >;
  let timer: ReturnType<typeof setInterval> | undefined;

  const socket: BrokerSocket & { readyState: number } = {
    readyState: 0,
    onopen: null,
    onmessage: null,
    onclose: null,
    send(data) {
      if (socket.readyState !== 1) return;
      let message: unknown;
      try {
        message = JSON.parse(data);
      } catch {
        return;
      }
      const event = message as Partial<CommandRequestedEvent>;
      if (event?.type !== "command.requested" || typeof event.data?.commandId !== "string") return;
      const reply = simulateCommand(event as CommandRequestedEvent, plcs);
      setTimeout(() => deliver(reply), 0);
    },
    close() {
      if (socket.readyState >= 2) return;
      socket.readyState = 3;
      clearInterval(timer);
      Object.values(plcs).forEach((plc) => plc.disconnect());
      setTimeout(() => socket.onclose?.({ code: 1000, reason: "Agente simulado parado" }), 0);
    },
  };

  const deliver = (event: object) => {
    if (socket.readyState === 1) socket.onmessage?.({ data: JSON.stringify(event) });
  };

  const cycle = () => {
    for (const station of STATIONS) {
      const values = plcs[station].read();
      deliver(stationTelemetry(station, values));
      if (station === "montagem" && values) deliver(robotTelemetry(values));
    }
  };

  setTimeout(() => {
    if (socket.readyState !== 0) return;
    Object.values(plcs).forEach((plc) => plc.connect());
    socket.readyState = 1;
    socket.onopen?.({});
    cycle();
    timer = setInterval(cycle, intervalMs);
  }, 0);

  return socket;
}

const KEY = "__smart40SimulatedAgent__";
/** Disparado no `window` quando o agente simulado liga ou desliga. */
export const SIMULATED_AGENT_EVENT = "smart40-simulated-agent";

type Store = { [KEY]?: boolean };

/** true enquanto o agente simulado roda nesta aba. Fica num global, então qualquer cópia do pacote vê o mesmo. */
export function isSimulatedAgentRunning(): boolean {
  return (globalThis as Store)[KEY] === true;
}

function setSimulatedAgent(running: boolean) {
  if (isSimulatedAgentRunning() === running) return;
  (globalThis as Store)[KEY] = running;
  window.dispatchEvent(new CustomEvent(SIMULATED_AGENT_EVENT));
}

/** Liga o agente simulado nesta aba: o `connectBroker` troca o broker por ele até `stopSimulatedAgent`. */
export function startSimulatedAgent(): void {
  setSimulatedAgent(true);
}

/** Desliga o agente simulado: o `connectBroker` volta ao broker (ou fica sem conexão, se não houver URL). */
export function stopSimulatedAgent(): void {
  setSimulatedAgent(false);
}

/** Avisa quando o agente simulado liga ou desliga. Retorna a função que cancela. */
export function onSimulatedAgentChange(listener: (running: boolean) => void): () => void {
  const handler = () => listener(isSimulatedAgentRunning());
  window.addEventListener(SIMULATED_AGENT_EVENT, handler);
  return () => window.removeEventListener(SIMULATED_AGENT_EVENT, handler);
}
