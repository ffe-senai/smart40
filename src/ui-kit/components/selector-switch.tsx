import { useId, type KeyboardEvent } from "react";
import { useUiKitStyles } from "../use-styles.js";

export interface SelectorOption {
  value: string;
  label: string;
}

export interface SelectorSwitchProps {
  /** De 2 a 4 posições, da esquerda para a direita. */
  options: SelectorOption[];
  value?: string;
  label?: string;
  disabled?: boolean;
  onChange?: (value: string) => void;
}

/** Ângulos das posições (graus, 0 = para cima). */
const ANGLES: Record<number, number[]> = { 2: [-45, 45], 3: [-60, 0, 60], 4: [-75, -25, 25, 75] };

/**
 * Chave seletora rotativa (ex.: MANUAL / AUTOMÁTICO). Clique no knob avança para a próxima posição;
 * clique num rótulo vai direto a ela; setas do teclado também giram.
 */
export function SelectorSwitch({ options, value, label, disabled = false, onChange }: SelectorSwitchProps) {
  const ref = useUiKitStyles<HTMLDivElement>();
  const labelId = useId();
  const list = options.slice(0, 4);
  const angles = ANGLES[list.length] ?? ANGLES[2]!;
  const index = Math.max(0, list.findIndex((option) => option.value === value));
  const select = (i: number) => {
    const next = list[(i + list.length) % list.length];
    if (!disabled && next && next.value !== value) onChange?.(next.value);
  };
  const onKey = (event: KeyboardEvent) => {
    if (event.key === "ArrowRight" || event.key === "ArrowUp") select(Math.min(index + 1, list.length - 1));
    else if (event.key === "ArrowLeft" || event.key === "ArrowDown") select(Math.max(index - 1, 0));
    else return;
    event.preventDefault();
  };

  return (
    <div ref={ref} className="s40-root s40-selector">
      {label && (
        <span id={labelId} className="s40-selector__label">
          {label}
        </span>
      )}
      <div className="s40-selector__dial" role="radiogroup" aria-labelledby={label ? labelId : undefined} onKeyDown={onKey}>
        {list.map((option, i) => {
          const rad = ((angles[i]! - 90) * Math.PI) / 180;
          const x = Math.cos(rad) * 58;
          const y = Math.sin(rad) * 58;
          return (
            <button
              key={option.value}
              type="button"
              role="radio"
              aria-checked={i === index}
              tabIndex={-1}
              disabled={disabled}
              className="s40-selector__mark"
              style={{ transform: `translate(calc(-50% + ${x}px), calc(-50% + ${y}px))` }}
              onClick={() => select(i)}
            >
              {option.label}
            </button>
          );
        })}
        <button
          type="button"
          className="s40-selector__knob"
          disabled={disabled}
          aria-label={`${label ?? "Seletora"}: ${list[index]?.label ?? ""}. Clique para mudar.`}
          style={{ transform: `rotate(${angles[index]}deg)` }}
          onClick={() => select(index + 1)}
        />
      </div>
    </div>
  );
}
