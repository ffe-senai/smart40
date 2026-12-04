// Testes do connectBroker contra um broker WebSocket de teste.
// Node 22+ tem WebSocket e CustomEvent globais; o `window` do bus vira um EventTarget.
import assert from "node:assert/strict";
import { once } from "node:events";
import { after, before, beforeEach, test } from "node:test";
import { WebSocketServer } from "ws";

globalThis.window = new EventTarget();
const { connectBroker, createEvent, emit, getSafeState, on } = await import("../dist/index.js");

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

const states = () => {
  const list = [];
  on("connection.state", (e) => list.push(e.data.state));
  return list;
};
const nextClient = () => once(server, "connection").then(([ws]) => ws);
const until = async (cond, ms = 3000) => {
  const end = Date.now() + ms;
  while (!cond()) {
    if (Date.now() > end) throw new Error("timeout");
    await new Promise((r) => setTimeout(r, 20));
  }
};
const telemetry = (station = "estoque") =>
  createEvent("machine.telemetry", {
    station, status: "RUNNING", mode: "AUTOMATIC", emergencyActive: false, safetyInterlockOk: true, alarmCodes: [],
  }, "gateway");

test("conecta, repassa a telemetria ao bus e informa o estado", async () => {
  const list = states();
  const received = [];
  on("machine.telemetry", (e) => received.push(e.data.station));
  const client = nextClient();
  conn = connectBroker(url);
  const ws = await client;
  await until(() => conn.state === "CONNECTED");
  ws.send(JSON.stringify(telemetry("montagem")));
  await until(() => received.length === 1);
  assert.deepEqual(received, ["montagem"]);
  assert.deepEqual(list.slice(0, 2), ["CONNECTING", "CONNECTED"]);
});

test("descarta mensagem inválida, versão errada e eventos que não vêm do broker", async () => {
  const seen = [];
  for (const t of ["machine.telemetry", "command.requested", "connection.state"]) on(t, (e) => seen.push(e.type));
  const client = nextClient();
  conn = connectBroker(url);
  const ws = await client;
  await until(() => conn.state === "CONNECTED");
  seen.length = 0;
  ws.send("não é json");
  ws.send(JSON.stringify({ ...telemetry(), schemaVersion: "0.1.0" }));
  ws.send(JSON.stringify(createEvent("command.requested", {
    commandId: "x", target: "machine", action: "START", sourceModule: "ihm", simulation: true,
  })));
  ws.send(JSON.stringify(createEvent("connection.state", { state: "STALE" })));
  ws.send(JSON.stringify({ tipo: "erro", mensagem: "Agente da bancada offline" }));
  ws.send(JSON.stringify(telemetry()));
  await until(() => seen.length >= 1);
  await new Promise((r) => setTimeout(r, 100));
  assert.deepEqual(seen, ["machine.telemetry"]);
});

test("envia command.requested ao broker e recebe o command.ack", async () => {
  const client = nextClient();
  conn = connectBroker(url, { settleMs: 0 });
  const ws = await client;
  await until(() => conn.state === "CONNECTED");
  ws.send(JSON.stringify(telemetry()));
  await until(() => !getSafeState().active);
  const acks = [];
  on("command.ack", (e) => acks.push(e.data));
  const sent = once(ws, "message");
  emit(createEvent("command.requested", {
    commandId: "c1", target: "machine", station: "estoque", action: "START", sourceModule: "ihm", simulation: true,
  }));
  const msg = JSON.parse((await sent)[0].toString());
  assert.equal(msg.type, "command.requested");
  assert.equal(msg.data.commandId, "c1");
  ws.send(JSON.stringify(createEvent("command.ack", { commandId: "c1", result: "SIMULATED" }, "gateway")));
  await until(() => acks.length === 1);
  assert.equal(acks[0].result, "SIMULATED");
});

test("sem conexão, o comando volta REJECTED na hora", async () => {
  conn = connectBroker("ws://127.0.0.1:1?token=x");
  const acks = [];
  on("command.ack", (e) => acks.push(e.data));
  emit(createEvent("command.requested", {
    commandId: "c2", target: "machine", action: "STOP", sourceModule: "ihm", simulation: true,
  }));
  assert.deepEqual(acks, [{ commandId: "c2", result: "REJECTED", message: "Sem conexão com o broker" }]);
});

test("STALE sem telemetria e volta a CONNECTED quando ela chega", async () => {
  const list = states();
  const client = nextClient();
  conn = connectBroker(url, { staleAfterMs: 300 });
  const ws = await client;
  await until(() => conn.state === "STALE", 3000);
  ws.send(JSON.stringify(telemetry()));
  await until(() => conn.state === "CONNECTED");
  assert.deepEqual(list.slice(0, 4), ["CONNECTING", "CONNECTED", "STALE", "CONNECTED"]);
});

test("reconecta sozinho com backoff quando o broker derruba a conexão", async () => {
  let client = nextClient();
  conn = connectBroker(url);
  (await client).terminate();
  await until(() => conn.state === "DISCONNECTED");
  client = nextClient();
  await client; // 1ª tentativa após 1 s
  await until(() => conn.state === "CONNECTED");
});

test("não reconecta com token inválido (4001)", async () => {
  const client = nextClient();
  conn = connectBroker(url);
  (await client).close(4001, "Token inválido");
  await until(() => conn.state === "DISCONNECTED");
  let reconnected = false;
  server.once("connection", () => { reconnected = true; });
  await new Promise((r) => setTimeout(r, 1500));
  assert.equal(reconnected, false);
});

test("uma conexão só: chamar de novo fecha a anterior", async () => {
  let client = nextClient();
  const first = connectBroker(url);
  await client;
  client = nextClient();
  conn = connectBroker(url);
  await client;
  assert.equal(first.state, "DISCONNECTED");
  await until(() => conn.state === "CONNECTED");
});
