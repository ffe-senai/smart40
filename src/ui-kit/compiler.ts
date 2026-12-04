import { createElement, type ComponentType } from "react";
import { createRoot, type Root } from "react-dom/client";
import { adoptUiKitStyles } from "./styles.js";

/**
 * Compilador React → Web Component.
 *
 * Transforma um componente React num Custom Element com Shadow DOM:
 * - o CSS do ui-kit é adotado no shadow root (uma folha por documento, compartilhada);
 * - atributos (kebab-case) e propriedades (camelCase) viram props, convertidas pelo tipo declarado;
 * - props de callback viram eventos DOM (`CustomEvent`, `bubbles` e `composed`, com o argumento em `detail`);
 * - o conteúdo do elemento entra como `children` por um `<slot>`;
 * - mover o elemento no DOM (o Dockview faz isso) não desmonta o React; remover, sim.
 *
 * `defineElement` registra só se a tag ainda não existe: cada módulo do App Shell carrega a própria cópia
 * do pacote, e o registro de Custom Elements é um só por página. Vale a versão de quem registrou primeiro.
 */

/** Como converter o atributo (string) na prop. `json` aceita objetos e listas. */
export type PropType = "string" | "number" | "boolean" | "json";

export interface ElementDefinition<P extends object> {
  /** Nome da tag; precisa ter hífen (ex.: `smart-led`). */
  tag: string;
  component: ComponentType<P>;
  /** Props expostas como atributo/propriedade, com o tipo de conversão. */
  props?: { [K in keyof P]?: PropType };
  /** Props de callback → nome do evento DOM. Ex.: `{ onPress: "press" }`. */
  events?: { [K in keyof P]?: string };
  /** Passa o conteúdo do elemento como `children` (via `<slot>`). */
  slot?: boolean;
}

const kebab = (name: string) => name.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`);

function parse(type: PropType, value: string | null): unknown {
  if (type === "boolean") return value !== null && value !== "false";
  if (value === null) return undefined;
  if (type === "number") return value.trim() === "" ? undefined : Number(value);
  if (type === "json") {
    try {
      return JSON.parse(value);
    } catch {
      console.warn(`[smart40/ui-kit] atributo JSON inválido: ${value}`);
      return undefined;
    }
  }
  return value;
}

/** Cria a classe do Custom Element para um componente React. */
export function toWebComponent<P extends object>(definition: ElementDefinition<P>): CustomElementConstructor {
  const props = Object.entries(definition.props ?? {}) as [string, PropType][];
  const events = Object.entries(definition.events ?? {}) as [string, string][];
  const byAttribute = new Map(props.map(([name, type]) => [kebab(name), [name, type] as const]));

  class SmartElement extends HTMLElement {
    static observedAttributes = [...byAttribute.keys()];

    _values: Record<string, unknown> = {};
    _mount: HTMLElement;
    _root: Root | null = null;
    _queued = false;

    constructor() {
      super();
      const shadow = this.attachShadow({ mode: "open" });
      adoptUiKitStyles(shadow);
      this._mount = document.createElement("span");
      this._mount.style.display = "contents";
      shadow.append(this._mount);
    }

    connectedCallback() {
      // Propriedade atribuída antes do registro (upgrade): sai da instância e passa pelo setter.
      for (const [name] of props) {
        if (Object.prototype.hasOwnProperty.call(this, name)) {
          const value = (this as Record<string, unknown>)[name];
          delete (this as Record<string, unknown>)[name];
          (this as Record<string, unknown>)[name] = value;
        }
      }
      this._root ??= createRoot(this._mount);
      this._render();
    }

    disconnectedCallback() {
      // Mover no DOM = desconectar e reconectar na mesma tarefa: só desmonta se não voltou.
      queueMicrotask(() => {
        if (this.isConnected || !this._root) return;
        this._root.unmount();
        this._root = null;
      });
    }

    attributeChangedCallback(attribute: string, _old: string | null, value: string | null) {
      const prop = byAttribute.get(attribute);
      if (!prop) return;
      this._values[prop[0]] = parse(prop[1], value);
      this._render();
    }

    /** Agrupa mudanças na mesma tarefa num render só. */
    _render() {
      if (this._queued) return;
      this._queued = true;
      queueMicrotask(() => {
        this._queued = false;
        if (!this._root) return;
        const all: Record<string, unknown> = { ...this._values };
        for (const [callback, event] of events) {
          all[callback] = (detail?: unknown) =>
            this.dispatchEvent(new CustomEvent(event, { detail, bubbles: true, composed: true }));
        }
        if (definition.slot) all.children = createElement("slot");
        this._root.render(createElement(definition.component as ComponentType<Record<string, unknown>>, all));
      });
    }
  }

  for (const [name] of props) {
    Object.defineProperty(SmartElement.prototype, name, {
      configurable: true,
      enumerable: true,
      get(this: SmartElement) {
        return this._values[name];
      },
      set(this: SmartElement, value: unknown) {
        this._values[name] = value;
        this._render();
      },
    });
  }

  return SmartElement;
}

/** Registra o Custom Element, se a tag ainda não estiver registrada nesta página. Retorna a classe em uso. */
export function defineElement<P extends object>(definition: ElementDefinition<P>): CustomElementConstructor {
  const existing = customElements.get(definition.tag);
  if (existing) return existing;
  const element = toWebComponent(definition);
  customElements.define(definition.tag, element);
  return element;
}
