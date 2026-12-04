// ui-kit: componentes React (SSR) e Web Components no Chromium (Playwright).
import assert from "node:assert/strict";
import { createReadStream } from "node:fs";
import { createServer } from "node:http";
import { extname, join } from "node:path";
import { after, before, test } from "node:test";
import { chromium } from "playwright";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";

const { StatusLed, IndustrialButton, Gauge, SelectorSwitch, DataTable } = await import("../dist/ui-kit/index.js");

test("React: componentes renderizam com as classes e atributos do kit", () => {
  assert.match(renderToStaticMarkup(createElement(StatusLed, { status: "danger", label: "Falha" })), /data-status="danger"/);
  const button = renderToStaticMarkup(createElement(IndustrialButton, { variant: "stop", disabled: true, disabledReason: "Safe State" }, "Parar"));
  assert.match(button, /data-variant="stop"/);
  assert.match(button, /disabled=""/);
  assert.match(button, /title="Safe State"/);
  const gauge = renderToStaticMarkup(createElement(Gauge, { value: 95, max: 100, warning: 70, danger: 90, unit: "%" }));
  assert.match(gauge, /data-level="danger"/);
  assert.match(gauge, /aria-valuenow="95"/);
  const selector = renderToStaticMarkup(createElement(SelectorSwitch, {
    value: "B", options: [{ value: "A", label: "A" }, { value: "B", label: "B" }],
  }));
  assert.match(selector, /aria-checked="true"[^>]*>B</);
  const table = renderToStaticMarkup(createElement(DataTable, { columns: [{ key: "a", label: "A" }], rows: [] }));
  assert.match(table, /Sem dados/);
});

// ---------- Web Components ----------
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".map": "application/json" };
let server;
let base;
let browser;
let page;
before(async () => {
  server = createServer((req, res) => {
    const path = new URL(req.url, "http://x").pathname;
    if (path === "/") {
      res.writeHead(200, { "content-type": "text/html" });
      // Carrega o bundle duas vezes (URLs diferentes = dois módulos), como dois módulos do App Shell.
      res.end(`<!doctype html><script type="module" src="/dist/ui-kit/elements.js?m=1"></script>
        <script type="module" src="/dist/ui-kit/elements.js?m=2"></script><div id="host"></div>`);
      return;
    }
    res.writeHead(200, { "content-type": TYPES[extname(path)] ?? "text/plain" });
    createReadStream(join(process.cwd(), path)).on("error", () => res.end()).pipe(res);
  }).listen(0);
  await new Promise((r) => server.once("listening", r));
  base = `http://127.0.0.1:${server.address().port}`;
  browser = await chromium.launch(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {});
  page = await browser.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto(base);
  await page.waitForFunction(() => customElements.get("smart-table"));
  await page.waitForTimeout(200);
  assert.deepEqual(errors, [], "carregar o bundle duas vezes não pode dar erro");
});
after(async () => { await browser?.close(); server?.close(); });

const html = (markup) => page.evaluate(async (m) => {
  const host = document.getElementById("host");
  host.innerHTML = m;
  await new Promise((r) => setTimeout(r, 50));
}, markup);
const shadow = (selector, inner) =>
  page.evaluate(([s, i]) => document.querySelector(s).shadowRoot.querySelector(i)?.outerHTML ?? null, [selector, inner]);

test("smart-led: atributos viram props e o CSS do kit vale dentro do shadow root", async () => {
  await html(`<smart-led status="ok" label="Operando"></smart-led>`);
  assert.match(await shadow("smart-led", ".s40-led"), /data-status="ok"/);
  const color = await page.evaluate(() =>
    getComputedStyle(document.querySelector("smart-led").shadowRoot.querySelector(".s40-led__light")).backgroundColor);
  assert.equal(color, "rgb(34, 197, 94)");
  await page.evaluate(() => document.querySelector("smart-led").setAttribute("status", "danger"));
  await page.waitForTimeout(50);
  assert.match(await shadow("smart-led", ".s40-led"), /data-status="danger"/);
});

test("o tema do host (--smart-*) atravessa o shadow DOM", async () => {
  await html(`<div style="--smart-status-ok: rgb(1, 2, 3)"><smart-led status="ok"></smart-led></div>`);
  const color = await page.evaluate(() =>
    getComputedStyle(document.querySelector("smart-led").shadowRoot.querySelector(".s40-led__light")).backgroundColor);
  assert.equal(color, "rgb(1, 2, 3)");
});

test("smart-button: conteúdo pelo slot, evento press composto e disabled", async () => {
  await html(`<smart-button variant="stop">Parar</smart-button>`);
  const text = await page.evaluate(() => document.querySelector("smart-button").textContent);
  assert.equal(text.trim(), "Parar");
  const pressed = await page.evaluate(async () => {
    let count = 0;
    document.addEventListener("press", () => count++, { once: true });
    document.querySelector("smart-button").shadowRoot.querySelector("button").click();
    return count;
  });
  assert.equal(pressed, 1);
  await page.evaluate(() => document.querySelector("smart-button").setAttribute("disabled", ""));
  await page.waitForTimeout(50);
  assert.match(await shadow("smart-button", "button"), /disabled=""/);
});

test("smart-gauge: propriedade numérica e nível por limite", async () => {
  await html(`<smart-gauge value="10" max="100" warning="70" danger="90"></smart-gauge>`);
  assert.match(await shadow("smart-gauge", ".s40-gauge"), /data-level="ok"/);
  await page.evaluate(() => { document.querySelector("smart-gauge").value = 91; });
  await page.waitForTimeout(50);
  assert.match(await shadow("smart-gauge", ".s40-gauge"), /data-level="danger"/);
});

test("smart-selector: atributo JSON e evento change com o valor", async () => {
  await html(`<smart-selector value="MANUAL" options='[{"value":"MANUAL","label":"Man"},{"value":"AUTOMATIC","label":"Auto"}]'></smart-selector>`);
  const detail = await page.evaluate(async () => {
    const el = document.querySelector("smart-selector");
    const got = new Promise((r) => el.addEventListener("change", (e) => r(e.detail), { once: true }));
    el.shadowRoot.querySelector(".s40-selector__knob").click();
    return got;
  });
  assert.equal(detail, "AUTOMATIC");
});

test("smart-table: propriedade definida antes do registro (upgrade) e mover no DOM não desmonta", async () => {
  const rows = await page.evaluate(async () => {
    const el = document.createElement("div");
    el.innerHTML = "<smart-table></smart-table>";
    const table = el.firstElementChild;
    table.columns = [{ key: "a", label: "A" }];
    table.rows = [{ a: 1 }, { a: 2 }];
    document.getElementById("host").replaceChildren(el);
    await new Promise((r) => setTimeout(r, 50));
    const before = table.shadowRoot.querySelector("tbody");
    document.body.append(table); // move
    await new Promise((r) => setTimeout(r, 50));
    const same = table.shadowRoot.querySelector("tbody") === before;
    const count = table.shadowRoot.querySelectorAll("tbody tr").length;
    table.remove();
    return { same, count };
  });
  assert.deepEqual(rows, { same: true, count: 2 });
});
