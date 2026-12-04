import type { CSSProperties, ReactNode } from "react";
import { useUiKitStyles } from "../use-styles.js";

/** Cores de sinalização (IEC 60073): verde normal, âmbar atenção, vermelho falha/emergência, cinza desligado. */
export type LedStatus = "ok" | "warning" | "danger" | "off" | "info";

export interface StatusLedProps {
  status?: LedStatus;
  /** Texto ao lado do LED; também é o nome acessível. */
  label?: string;
  /** Pisca (ex.: aguardando, conectando). Desliga com `prefers-reduced-motion`. */
  blink?: boolean;
  /** Diâmetro em px. Padrão: 12. */
  size?: number;
  children?: ReactNode;
}

const STATUS_TEXT: Record<LedStatus, string> = {
  ok: "Normal",
  warning: "Atenção",
  danger: "Falha",
  off: "Desligado",
  info: "Informação",
};

/** Sinaleiro (LED) de status. */
export function StatusLed({ status = "off", label, blink = false, size, children }: StatusLedProps) {
  const ref = useUiKitStyles<HTMLSpanElement>();
  return (
    <span
      ref={ref}
      className="s40-root s40-led"
      data-status={status}
      data-blink={blink || undefined}
      role="img"
      aria-label={label ?? STATUS_TEXT[status]}
      style={size ? ({ "--s40-led-size": `${size}px` } as CSSProperties) : undefined}
    >
      <span className="s40-led__light" aria-hidden />
      {label && <span aria-hidden>{label}</span>}
      {children}
    </span>
  );
}
