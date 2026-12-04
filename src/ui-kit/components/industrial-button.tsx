import type { ReactNode } from "react";
import { useUiKitStyles } from "../use-styles.js";

export type IndustrialButtonVariant = "neutral" | "start" | "stop" | "reset" | "warning" | "emergency";

export interface IndustrialButtonProps {
  /** `start` verde, `stop` vermelho, `reset` azul, `warning` âmbar, `emergency` cogumelo vermelho com anel amarelo. */
  variant?: IndustrialButtonVariant;
  size?: "md" | "sm";
  disabled?: boolean;
  /** Motivo do bloqueio (ex.: o de `commandBlockReason`); vira o title e a descrição acessível. */
  disabledReason?: string;
  /** Texto do botão (no Web Component, o conteúdo do elemento). */
  children?: ReactNode;
  onPress?: () => void;
}

/** Botão de painel industrial. */
export function IndustrialButton({
  variant = "neutral",
  size = "md",
  disabled = false,
  disabledReason,
  children,
  onPress,
}: IndustrialButtonProps) {
  const ref = useUiKitStyles<HTMLButtonElement>();
  return (
    <button
      ref={ref}
      type="button"
      className="s40-root s40-button"
      data-variant={variant}
      data-size={size}
      disabled={disabled}
      title={disabled ? disabledReason : undefined}
      aria-description={disabled ? disabledReason : undefined}
      onClick={() => onPress?.()}
    >
      {children ?? (variant === "emergency" ? "Emergência" : null)}
    </button>
  );
}
