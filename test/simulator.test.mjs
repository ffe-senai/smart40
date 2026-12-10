// Agente simulado: entra no lugar do broker no connectBroker e sai dele ao parar.
import assert from "node:assert/strict";
import { once } from "node:events";
import { after, afterEach, before, test } from "node:test";
import { WebSocketServer } from "ws";

globalThis.window = new EventTarget();
const {
  connectBroker,
  createEvent,
  emit,
  getSafeState,
  isSimulatedAgentRunning,
  on,
  startSimulatedAgent,
  stopSimulatedAgent,
} = await import("../dist/index.js");

let server;
let url;
let conn;
before(async () => {
  server = new WebSocketServer({ port: 0 });
  await once(server, "listening");
  url = `ws://127.0.0.1:${server.address().port}?token=unidade1-grupo1`;
});
after(() => server.close());
afterEach(() => {
  conn?.close();
  stopSimulatedAgent();
});

const until = async (cond, ms = 3000) => {
  const end = Date.now() + ms;
  while (!cond()) {
    if (Date.now() > end) throw new Error("timeout");
    await new Promise((r) => setTimeout(r, 20));
  }
};
const command = (action, data = {}) =>
  createEvent("command.requested", {
    commandId: `${action}-${Math.random()}`, target: "machine", action, sourceModule: "ihm", simulation: false, ...data,
  });
const ackOf = (event) =>
  new Promise((resolve) => {
    const off = on("command.ack", (ack) => {
      if (ack.data.commandId !== event.data.commandId) return;
      off();
      resolve(ack.data);
    });
    emit(event);
  });

test("sem broker: o agente simulado conecta, publica as 4 estações e o robô, e libera o Safe State", async () => {
  const seen = new Set();
  const off = on("machine.telemetry", (event) => seen.add(event.data.station));
  let robot = 0;
  const offRobot = on("robot.telemetry", () => robot++);

  startSimulatedAgent();
  assert.equal(isSimulatedAgentRunning(), true);
  conn = connectBroker(null, { settleMs: 0 });
  await until(() => conn.state === "CONNECTED");
  await until(() => seen.size === 4 && robot > 0);
  await until(() => !getSafeState().active);
  off();
  offRobot();
});

test("comandos: simulation true é SIMULATED; false escreve nos CLPs simulados", async () => {
  startSimulatedAgent();
  conn = connectBroker(null, { settleMs: 0 });
  await until(() => !getSafeState().active);

  assert.equal((await ackOf(command("START", { station: "estoque", simulation: true }))).result, "SIMULATED");
  assert.equal((await ackOf(command("MOVE_LEFT", { station: "estoque" }))).result, "REJECTED");

  const status = {};
  const off = on("machine.telemetry", (event) => (status[event.data.station] = event.data.status));
  assert.equal((await ackOf(command("EMERGENCY_STOP"))).result, "ACCEPTED");
  await until(() => ["estoque", "processo", "montagem", "expedicao"].every((s) => status[s] === "EMERGENCY"));
  assert.ok(getSafeState().reasons.some((r) => r.code === "STATION_UNSAFE"));

  for (const station of ["estoque", "processo", "montagem", "expedicao"]) {
    assert.equal((await ackOf(command("RESET", { station }))).result, "ACCEPTED");
  }
  await until(() => Object.values(status).every((s) => s !== "EMERGENCY"));
  off();
});

test("sem broker: parar o agente deixa a conexão DISCONNECTED", async () => {
  startSimulatedAgent();
  conn = connectBroker(null, { settleMs: 0 });
  await until(() => conn.state === "CONNECTED");
  stopSimulatedAgent();
  await until(() => conn.state === "DISCONNECTED");
  assert.equal(getSafeState().active, true);
});

test("com broker: o agente simulado entra no lugar dele e, ao parar, a conexão volta ao broker", async () => {
  const first = once(server, "connection").then(([ws]) => ws);
  conn = connectBroker(url, { settleMs: 0 });
  const ws = await first;
  await until(() => conn.state === "CONNECTED");

  startSimulatedAgent();
  await once(ws, "close"); // a conexão com o broker é fechada
  let telemetry = 0;
  const off = on("machine.telemetry", () => telemetry++);
  await until(() => telemetry > 0 && conn.state === "CONNECTED");
  off();

  const back = once(server, "connection");
  stopSimulatedAgent();
  await back;
  await until(() => conn.state === "CONNECTED");
});
