/**
 * CSS do ui-kit. Fica num módulo TS (e não num .css) para ser injetado por código onde o componente
 * está: no `document`, no shadow root de um módulo do App Shell ou no shadow root de um Web Component.
 *
 * Cores e medidas vêm das variáveis `--smart-*` do tema (atravessam o shadow DOM); os valores depois da
 * vírgula são o tema escuro padrão, para o componente funcionar mesmo fora do App Shell.
 * Classes com prefixo `s40-` para não colidir com o CSS de quem usa.
 */
export const UI_KIT_CSS = /* css */ `
.s40-root {
  --s40-ok: var(--smart-status-ok, #22c55e);
  --s40-ok-glow: var(--smart-status-ok-glow, rgba(34, 197, 94, 0.3));
  --s40-warning: var(--smart-status-warning, #f59e0b);
  --s40-warning-glow: var(--smart-status-warning-glow, rgba(245, 158, 11, 0.3));
  --s40-danger: var(--smart-status-danger, #ef4444);
  --s40-danger-glow: var(--smart-status-danger-glow, rgba(239, 68, 68, 0.4));
  --s40-off: var(--smart-status-off, #64748b);
  --s40-info: var(--smart-accent-primary, #0284c7);
  --s40-surface: var(--smart-bg-surface, #1e293b);
  --s40-surface-hover: var(--smart-bg-surface-hover, #334155);
  --s40-input: var(--smart-bg-input, #020617);
  --s40-border: var(--smart-border-color, #334155);
  --s40-focus: var(--smart-border-focus, #38bdf8);
  --s40-text: var(--smart-text-primary, #f8fafc);
  --s40-text-2: var(--smart-text-secondary, #94a3b8);
  --s40-muted: var(--smart-text-muted, #64748b);
  --s40-digital: var(--smart-text-digital, #22d3ee);
  --s40-radius: var(--smart-radius-sm, 4px);
  --s40-radius-md: var(--smart-radius-md, 8px);
  --s40-font: var(--smart-font-family, system-ui, sans-serif);
  --s40-mono: var(--smart-font-mono, ui-monospace, monospace);
  font-family: var(--s40-font);
  color: var(--s40-text);
  box-sizing: border-box;
}
.s40-root *, .s40-root *::before, .s40-root *::after { box-sizing: inherit; }
:host { display: inline-block; }
:host([hidden]) { display: none; }
:host(smart-table) { display: block; }

/* ---------- LED ---------- */
.s40-led { display: inline-flex; align-items: center; gap: 8px; font-size: 12px; font-weight: 600;
  letter-spacing: 0.05em; text-transform: uppercase; color: var(--s40-text-2); }
.s40-led__light { width: var(--s40-led-size, 12px); height: var(--s40-led-size, 12px); border-radius: 50%;
  flex: none; background: var(--s40-off); box-shadow: inset 0 -2px 3px rgba(0, 0, 0, 0.35); }
.s40-led[data-status="ok"] .s40-led__light { background: var(--s40-ok); box-shadow: 0 0 10px var(--s40-ok-glow), inset 0 -2px 3px rgba(0,0,0,.25); }
.s40-led[data-status="warning"] .s40-led__light { background: var(--s40-warning); box-shadow: 0 0 10px var(--s40-warning-glow), inset 0 -2px 3px rgba(0,0,0,.25); }
.s40-led[data-status="danger"] .s40-led__light { background: var(--s40-danger); box-shadow: 0 0 10px var(--s40-danger-glow), inset 0 -2px 3px rgba(0,0,0,.25); }
.s40-led[data-status="info"] .s40-led__light { background: var(--s40-info); }
.s40-led[data-blink] .s40-led__light { animation: s40-blink 1s steps(2, jump-none) infinite; }
@keyframes s40-blink { 50% { opacity: 0.25; } }

/* ---------- Botão industrial ---------- */
.s40-button { display: inline-flex; align-items: center; justify-content: center; gap: 8px; min-height: 44px;
  min-width: 96px; padding: 0 18px; border: 2px solid var(--s40-border); border-radius: var(--s40-radius);
  background: linear-gradient(180deg, var(--s40-surface-hover), var(--s40-surface)); color: var(--s40-text);
  font: 700 14px/1 var(--s40-font); letter-spacing: 0.08em; text-transform: uppercase; cursor: pointer;
  box-shadow: 0 3px 0 rgba(0, 0, 0, 0.45); transition: transform 0.08s, box-shadow 0.08s, filter 0.15s; }
.s40-button:hover:not(:disabled) { filter: brightness(1.12); }
.s40-button:active:not(:disabled) { transform: translateY(2px); box-shadow: 0 1px 0 rgba(0, 0, 0, 0.45); }
.s40-button:focus-visible { outline: 3px solid var(--s40-focus); outline-offset: 2px; }
.s40-button:disabled { cursor: not-allowed; opacity: 0.45; box-shadow: none; }
.s40-button[data-variant="start"] { background: linear-gradient(180deg, #16a34a, #15803d); border-color: var(--s40-ok); color: #fff; }
.s40-button[data-variant="stop"] { background: linear-gradient(180deg, #dc2626, #b91c1c); border-color: var(--s40-danger); color: #fff; }
.s40-button[data-variant="reset"] { background: linear-gradient(180deg, #2563eb, #1d4ed8); border-color: var(--s40-info); color: #fff; }
.s40-button[data-variant="warning"] { background: linear-gradient(180deg, #f59e0b, #d97706); border-color: var(--s40-warning); color: #111; }
.s40-button[data-variant="emergency"] { width: 96px; height: 96px; min-width: 0; padding: 0; border-radius: 50%;
  border: 6px solid #facc15; background: radial-gradient(circle at 35% 30%, #f87171, #b91c1c 60%, #7f1d1d);
  box-shadow: 0 5px 0 #713f12, 0 0 0 3px #111; font-size: 11px; color: #fff; }
.s40-button[data-variant="emergency"]:active:not(:disabled) { transform: translateY(4px); box-shadow: 0 1px 0 #713f12, 0 0 0 3px #111; }
.s40-button[data-size="sm"] { min-height: 32px; min-width: 64px; padding: 0 12px; font-size: 12px; }

/* ---------- Gauge ---------- */
.s40-gauge { display: inline-flex; flex-direction: column; align-items: center; gap: 2px; width: var(--s40-gauge-size, 160px); }
.s40-gauge svg { width: 100%; height: auto; overflow: visible; }
.s40-gauge__track { fill: none; stroke: var(--s40-input); stroke-width: 12; stroke-linecap: round; }
.s40-gauge__value { fill: none; stroke: var(--s40-ok); stroke-width: 12; stroke-linecap: round; transition: stroke-dashoffset 0.3s, stroke 0.3s; }
.s40-gauge[data-level="warning"] .s40-gauge__value { stroke: var(--s40-warning); }
.s40-gauge[data-level="danger"] .s40-gauge__value { stroke: var(--s40-danger); }
.s40-gauge__number { font: 700 26px/1 var(--s40-mono); fill: var(--s40-digital); }
.s40-gauge__unit { font: 600 11px/1 var(--s40-font); fill: var(--s40-text-2); text-transform: uppercase; letter-spacing: 0.08em; }
.s40-gauge__label { font-size: 12px; font-weight: 600; letter-spacing: 0.06em; text-transform: uppercase; color: var(--s40-text-2); }
.s40-gauge[data-stale] .s40-gauge__number { fill: var(--s40-muted); }

/* ---------- Chave seletora ---------- */
.s40-selector { display: inline-flex; flex-direction: column; align-items: center; gap: 8px; }
.s40-selector__label { font-size: 12px; font-weight: 600; letter-spacing: 0.06em; text-transform: uppercase; color: var(--s40-text-2); }
.s40-selector__dial { position: relative; width: 112px; height: 112px; }
.s40-selector__knob { position: absolute; inset: 22px; border-radius: 50%; border: 2px solid var(--s40-border);
  background: radial-gradient(circle at 35% 30%, #475569, #1e293b 70%); box-shadow: 0 4px 8px rgba(0,0,0,.5);
  cursor: pointer; padding: 0; transition: transform 0.2s; }
.s40-selector__knob::after { content: ""; position: absolute; left: calc(50% - 4px); top: 4px; width: 8px; height: 46%;
  border-radius: 4px; background: var(--s40-text); }
.s40-selector__knob:focus-visible { outline: 3px solid var(--s40-focus); outline-offset: 3px; }
.s40-selector__knob:disabled { cursor: not-allowed; opacity: 0.5; }
.s40-selector__mark { position: absolute; left: 50%; top: 50%; font: 700 10px/1 var(--s40-font); letter-spacing: 0.06em;
  text-transform: uppercase; color: var(--s40-muted); white-space: nowrap; background: none; border: 0; padding: 2px; cursor: pointer; }
.s40-selector__mark[aria-checked="true"] { color: var(--s40-text); }
.s40-selector__mark:disabled { cursor: not-allowed; }

/* ---------- Tabela ---------- */
.s40-table-wrap { overflow: auto; border: 1px solid var(--s40-border); border-radius: var(--s40-radius-md); background: var(--s40-surface); }
.s40-table { width: 100%; border-collapse: collapse; font-size: 13px; }
.s40-table caption { padding: 10px 12px; text-align: left; font-size: 12px; font-weight: 600; letter-spacing: 0.06em; text-transform: uppercase; color: var(--s40-text-2); }
.s40-table th { position: sticky; top: 0; padding: 8px 12px; text-align: left; font-size: 11px; font-weight: 700;
  letter-spacing: 0.08em; text-transform: uppercase; color: var(--s40-text-2); background: var(--s40-input); border-bottom: 1px solid var(--s40-border); }
.s40-table td { padding: 8px 12px; border-bottom: 1px solid var(--s40-border); }
.s40-table tr:last-child td { border-bottom: 0; }
.s40-table tbody tr:hover { background: var(--s40-surface-hover); }
.s40-table td[data-align="right"], .s40-table th[data-align="right"] { text-align: right; font-family: var(--s40-mono); }
.s40-table__empty { padding: 16px 12px; color: var(--s40-muted); text-align: center; }
.s40-table[data-stale] td { color: var(--s40-muted); }

@media (prefers-reduced-motion: reduce) {
  .s40-led[data-blink] .s40-led__light { animation: none; }
  .s40-button, .s40-gauge__value, .s40-selector__knob { transition: none; }
}
`;

const sheets = new WeakMap<Document, CSSStyleSheet>();
const fallbackDone = new WeakSet<Node>();

/**
 * Garante o CSS do ui-kit na raiz onde o elemento está (document ou shadow root).
 * Uma folha (`CSSStyleSheet`) por documento, compartilhada por todas as raízes: popouts do Dockview
 * abrem outro documento, e uma folha só pode ser adotada no documento em que foi criada.
 */
export function adoptUiKitStyles(root: Document | ShadowRoot): void {
  // nodeType em vez de instanceof: um popout é outro window, com outro construtor Document.
  const isDoc = root.nodeType === 9;
  const doc = isDoc ? (root as Document) : (root.ownerDocument as Document);
  const view = doc.defaultView;
  if (view && "adoptedStyleSheets" in root && "replaceSync" in view.CSSStyleSheet.prototype) {
    let sheet = sheets.get(doc);
    if (!sheet) {
      sheet = new view.CSSStyleSheet();
      sheet.replaceSync(UI_KIT_CSS);
      sheets.set(doc, sheet);
    }
    if (!root.adoptedStyleSheets.includes(sheet)) root.adoptedStyleSheets = [...root.adoptedStyleSheets, sheet];
    return;
  }
  // Navegador sem folhas construídas: um <style> por raiz.
  if (fallbackDone.has(root)) return;
  fallbackDone.add(root);
  const style = doc.createElement("style");
  style.dataset.smart40UiKit = "";
  style.textContent = UI_KIT_CSS;
  (isDoc ? (root as Document).head : root).append(style);
}
