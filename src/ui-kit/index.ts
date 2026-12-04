/**
 * ui-kit da Estação SMART 4.0 — componentes React.
 *
 * ```tsx
 * import { StatusLed, IndustrialButton } from "@ffe-senai/smart40/ui-kit";
 * ```
 *
 * O CSS é injetado sozinho onde o componente monta (document ou shadow root). Sem React, use os
 * Web Components de `@ffe-senai/smart40/ui-kit/elements`.
 * @module
 */
export * from "./components/status-led.js";
export * from "./components/industrial-button.js";
export * from "./components/gauge.js";
export * from "./components/selector-switch.js";
export * from "./components/data-table.js";
export { adoptUiKitStyles, UI_KIT_CSS } from "./styles.js";
export { toWebComponent, defineElement, type ElementDefinition, type PropType } from "./compiler.js";
