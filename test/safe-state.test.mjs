// Safe State, validação e notificações do connectBroker, contra um broker WebSocket de teste.
import assert from "node:assert/strict";
import { once } from "node:events";
import { after, before, beforeEach, test } from "node:test";
import { WebSocketServer } from "ws";

globalThis.window = new EventTarget();
const { connectBroker, createEvent, emit, getSafeState, on, onNotify, onSafeStateChange, validateEvent } =
  await import("../dist/index.js");

let server;
let url;
let conn;
before(async () => {
  server = new WebSocketServer({ port: 0 });
  await once(server, "listening");
  url = `ws://127.0.0.1:${server.address().port}?token=unidade1-grupo1`;
});
after(() => { conn?.close(); server.close(); });
beforeEach(() => conn?.close());

const nextClient = () => once(server, "connection").then(([ws]) => ws);
const until = async (cond, ms = 3000) => {
  const end = Date.now() + ms;
  while (!cond()) {
    if (Date.now() > end) throw new Error("timeout");
    await new Promise((r) => setTimeout(r, 20));
  }
};
const machine = (data = {}) =>
  createEvent("machine.telemetry", {
    station: "estoque", status: "RUNNING", mode: "AUTOMATIC", emergencyActive: false, safetyInterlockOk: true,
    alarmCodes: [], ...data,
  }, "gateway");
const command = (action, commandId = action) =>
  createEvent("command.requested", {
    commandId, target: "machine", station: "estoque", action, sourceModule: "ihm", simulation: true,
  });
const codes = () => getSafeState().reasons.map((r) => r.code);
const connected = async (options = {}) => {
  const client = nextClient();
  conn = connectBroker(url, { settleMs: 0, ...options });
  const ws = await client;
  await until(() => conn.state === "CONNECTED");
  return ws;
};

test("sem broker, o Safe State está ativo", () => {
  assert.equal(getSafeState().active, true);
  assert.deepEqual(codes(), ["NO_BROKER"]);
});

test("conectado, só sai do Safe State depois de telemetria válida", async () => {
  const ws = await connected();
  assert.deepEqual(codes(), ["AWAITING_TELEMETRY"]);
  ws.send(JSON.stringify(machine()));
  await until(() => !getSafeState().active);
  assert.equal(getSafeState().stale, false);
});

test("exige settleMs de telemetria boa antes de sair", async () => {
  const ws = await connected({ settleMs: 1200 });
  ws.send(JSON.stringify(machine()));
  await new Promise((r) => setTimeout(r, 300));
  assert.equal(getSafeState().active, true);
  await until(() => !getSafeState().active, 3000);
});

test("estação em emergência: bloqueia START, deixa passar STOP e RESET", async () => {
  const ws = await connected();
  ws.send(JSON.stringify(machine({ status: "EMERGENCY", emergencyActive: true, alarmCodes: ["EMERGENCIA_ATIVADA"] })));
  await until(() => codes().includes("STATION_UNSAFE"));
  assert.match(getSafeState().reasons[0].message, /Estoque em emergência \(EMERGENCIA_ATIVADA\)/);

  const acks = [];
  on("command.ack", (e) => acks.push(e.data));
  const sent = [];
  ws.on("message", (m) => sent.push(JSON.parse(m.toString()).data.action));
  emit(command("START"));
  emit(command("STOP"));
  emit(command("RESET"));
  await until(() => sent.length === 2);
  assert.deepEqual(sent, ["STOP", "RESET"]);
  assert.equal(acks.length, 1);
  assert.equal(acks[0].result, "REJECTED");
  assert.match(acks[0].message, /^Safe State: Estoque em emergência/);
});

test("intertravamento aberto e status desconhecido também ativam", async () => {
  const ws = await connected();
  ws.send(JSON.stringify(machine({ safetyInterlockOk: false })));
  ws.send(JSON.stringify(machine({ station: "montagem", status: "UNKNOWN" })));
  await until(() => getSafeState().reasons.length === 2);
  ws.send(JSON.stringify(machine()));
  ws.send(JSON.stringify(machine({ station: "montagem" })));
  await until(() => !getSafeState().active);
});

test("robô em FAULT ativa", async () => {
  const ws = await connected();
  ws.send(JSON.stringify(machine()));
  ws.send(JSON.stringify(createEvent("robot.telemetry", {
    jointAnglesDeg: [0, 0, 0, 0, 0, 0], cartesianMm: { x: 0, y: 0, z: 0 }, gripper: "OPEN", speedPercent: 0,
    programStatus: "FAULT",
  }, "gateway")));
  await until(() => codes().includes("ROBOT_FAULT"));
});

test("telemetria congelada: STALE com notificação persistente, que some quando volta", async () => {
  const shown = [];
  const hidden = [];
  const off = onNotify((n) => shown.push(n), (id) => hidden.push(id));
  const ws = await connected({ staleAfterMs: 300 });
  ws.send(JSON.stringify(machine()));
  await until(() => codes().includes("STALE"), 3000);
  assert.equal(getSafeState().stale, true);
  assert.ok(getSafeState().frozenAt);
  const stale = shown.find((n) => n.id === "safe-state:stale");
  assert.equal(stale.title, "Dados congelados");
  assert.equal(stale.persistent, true);

  ws.send(JSON.stringify(machine()));
  await until(() => !getSafeState().active);
  assert.ok(hidden.includes("safe-state:stale"));
  off();
});

test("token recusado (4001) fica em Safe State com o motivo", async () => {
  const ws = await connected();
  ws.close(4001, "Token inválido");
  await until(() => codes().includes("AUTH"));
  assert.match(getSafeState().reasons[0].message, /4001/);
  const acks = [];
  on("command.ack", (e) => acks.push(e.data));
  emit(command("STOP", "s1"));
  assert.equal(acks[0].result, "REJECTED");
});

test("payload inválido é descartado sem derrubar a conexão", async () => {
  const ws = await connected();
  const seen = [];
  on("machine.telemetry", (e) => seen.push(e.data.status));
  ws.send(JSON.stringify(machine({ status: "LIGADO" })));
  ws.send(JSON.stringify(machine({ alarmCodes: "x" })));
  ws.send(JSON.stringify({ ...machine(), timestamp: "ontem" }));
  ws.send(JSON.stringify(machine()));
  await until(() => seen.length === 1);
  assert.deepEqual(seen, ["RUNNING"]);
  assert.equal(conn.state, "CONNECTED");
});

test("{ tipo: 'erro' } do broker vira notificação", async () => {
  const shown = [];
  const off = onNotify((n) => shown.push(n));
  const ws = await connected();
  ws.send(JSON.stringify({ tipo: "erro", mensagem: "Agente da bancada offline" }));
  await until(() => shown.some((n) => n.title === "Erro do broker"));
  assert.equal(shown.find((n) => n.title === "Erro do broker").message, "Agente da bancada offline");
  off();
});

test("onSafeStateChange avisa as mudanças e o objeto é estável entre elas", async () => {
  let calls = 0;
  const off = onSafeStateChange(() => calls++);
  const ws = await connected();
  const before = getSafeState();
  assert.equal(getSafeState(), before);
  ws.send(JSON.stringify(machine()));
  await until(() => !getSafeState().active);
  assert.ok(calls >= 2);
  off();
});

test("validateEvent aponta o campo inválido", () => {
  assert.equal(validateEvent(machine()), null);
  assert.match(validateEvent(machine({ station: "fora" })), /station/);
  assert.match(
    validateEvent({ type: "robot.telemetry", timestamp: new Date().toISOString(), data: { jointAnglesDeg: [1] } }),
    /jointAnglesDeg/,
  );
});
