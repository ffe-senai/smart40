/**
 * ui-kit da Estação SMART 4.0 — Web Components. Importar registra as tags (uma vez por página):
 *
 * ```html
 * <script type="module">import "@ffe-senai/smart40/ui-kit/elements";</script>
 * <smart-led status="ok" label="Operando"></smart-led>
 * <smart-button variant="stop">Parar</smart-button>
 * ```
 *
 * O bundle traz o próprio React: funciona em qualquer framework (ou sem nenhum).
 * @module
 */
import { DataTable, type DataTableProps } from "./components/data-table.js";
import { Gauge, type GaugeProps } from "./components/gauge.js";
import { IndustrialButton, type IndustrialButtonProps } from "./components/industrial-button.js";
import { SelectorSwitch, type SelectorSwitchProps } from "./components/selector-switch.js";
import { StatusLed, type StatusLedProps } from "./components/status-led.js";
import { defineElement } from "./compiler.js";

/** `<smart-led status="ok|warning|danger|off|info" label blink size>` */
export const SmartLed = defineElement<StatusLedProps>({
  tag: "smart-led",
  component: StatusLed,
  props: { status: "string", label: "string", blink: "boolean", size: "number" },
  slot: true,
});

/** `<smart-button variant size disabled disabled-reason>Texto</smart-button>`; evento `press`. */
export const SmartButton = defineElement<IndustrialButtonProps>({
  tag: "smart-button",
  component: IndustrialButton,
  props: { variant: "string", size: "string", disabled: "boolean", disabledReason: "string" },
  events: { onPress: "press" },
  slot: true,
});

/** `<smart-gauge value min max unit label warning danger decimals stale>` */
export const SmartGauge = defineElement<GaugeProps>({
  tag: "smart-gauge",
  component: Gauge,
  props: {
    value: "number",
    min: "number",
    max: "number",
    unit: "string",
    label: "string",
    warning: "number",
    danger: "number",
    decimals: "number",
    stale: "boolean",
  },
});

/** `<smart-selector options='[{"value":"MANUAL","label":"Man"}]' value label disabled>`; evento `change` (detail: valor). */
export const SmartSelector = defineElement<SelectorSwitchProps>({
  tag: "smart-selector",
  component: SelectorSwitch,
  props: { options: "json", value: "string", label: "string", disabled: "boolean" },
  events: { onChange: "change" },
});

/** `<smart-table columns='[...]' rows='[...]' caption empty row-key stale>`; `columns` e `rows` também como propriedade. */
export const SmartTable = defineElement<DataTableProps>({
  tag: "smart-table",
  component: DataTable,
  props: { columns: "json", rows: "json", caption: "string", empty: "string", rowKey: "string", stale: "boolean" },
});

type Props<T> = Partial<Omit<T, `on${string}` | "children">>;

declare global {
  interface HTMLElementTagNameMap {
    "smart-led": HTMLElement & Props<StatusLedProps>;
    "smart-button": HTMLElement & Props<IndustrialButtonProps>;
    "smart-gauge": HTMLElement & Props<GaugeProps>;
    "smart-selector": HTMLElement & Props<SelectorSwitchProps>;
    "smart-table": HTMLElement & Props<DataTableProps>;
  }
}
