import { useUiKitStyles } from "../use-styles.js";

export interface GaugeProps {
  value: number;
  min?: number;
  max?: number;
  unit?: string;
  label?: string;
  /** A partir deste valor o arco fica âmbar. */
  warning?: number;
  /** A partir deste valor o arco fica vermelho. */
  danger?: number;
  /** Casas decimais. Padrão: 0. */
  decimals?: number;
  /** Dado desatualizado (ex.: `useSafeState().stale`): o número fica apagado. */
  stale?: boolean;
}

// Arco de 240°, de -210° a 30° (abertura embaixo).
const R = 60;
const START = (-210 * Math.PI) / 180;
const SWEEP = (240 * Math.PI) / 180;
const point = (angle: number) => [70 + R * Math.cos(angle), 70 + R * Math.sin(angle)] as const;
const [x0, y0] = point(START);
const [x1, y1] = point(START + SWEEP);
const ARC = `M ${x0} ${y0} A ${R} ${R} 0 1 1 ${x1} ${y1}`;
const LENGTH = R * SWEEP;

/** Mostrador analógico (arco) com o valor digital no centro. */
export function Gauge({ value, min = 0, max = 100, unit, label, warning, danger, decimals = 0, stale = false }: GaugeProps) {
  const ref = useUiKitStyles<HTMLDivElement>();
  const valid = Number.isFinite(value);
  const ratio = valid && max > min ? Math.min(1, Math.max(0, (value - min) / (max - min))) : 0;
  const level = !valid ? "ok" : danger !== undefined && value >= danger ? "danger" : warning !== undefined && value >= warning ? "warning" : "ok";
  const text = valid ? value.toFixed(decimals) : "—";

  return (
    <div
      ref={ref}
      className="s40-root s40-gauge"
      data-level={level}
      data-stale={stale || undefined}
      role="meter"
      aria-valuemin={min}
      aria-valuemax={max}
      aria-valuenow={valid ? value : undefined}
      aria-valuetext={`${text}${unit ? ` ${unit}` : ""}${stale ? " (desatualizado)" : ""}`}
      aria-label={label}
    >
      <svg viewBox="0 0 140 118" aria-hidden>
        <path className="s40-gauge__track" d={ARC} />
        <path className="s40-gauge__value" d={ARC} strokeDasharray={LENGTH} strokeDashoffset={LENGTH * (1 - ratio)} />
        <text className="s40-gauge__number" x="70" y="74" textAnchor="middle">
          {text}
        </text>
        {unit && (
          <text className="s40-gauge__unit" x="70" y="94" textAnchor="middle">
            {unit}
          </text>
        )}
      </svg>
      {label && <span className="s40-gauge__label">{label}</span>}
    </div>
  );
}
