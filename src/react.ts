import { useSyncExternalStore } from "react";
import { getSafeState, onSafeStateChange, type SafeState } from "./safe-state.js";
import { isSimulatedAgentRunning, onSimulatedAgentChange } from "./simulator.js";

/**
 * Safe State em componentes React: re-renderiza quando ele muda.
 *
 * ```tsx
 * const safe = useSafeState();
 * <button disabled={safe.active}>Iniciar</button>
 * <Valor className={safe.stale ? "opacity-50" : ""} />
 * ```
 */
export function useSafeState(): SafeState {
  return useSyncExternalStore(onSafeStateChange, getSafeState, getSafeState);
}

/** true enquanto o agente simulado roda nesta aba (`startSimulatedAgent`). */
export function useSimulatedAgent(): boolean {
  return useSyncExternalStore(onSimulatedAgentChange, isSimulatedAgentRunning, () => false);
}
