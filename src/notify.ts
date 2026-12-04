/**
 * Barramento de notificações: avisos para o operador (alarmes, erros do broker, Safe State).
 * Não faz parte do contrato de eventos da planta: é um canal da página, pelo `window`.
 * Quem mostra é o App Shell (toast + som); qualquer módulo pode publicar.
 */

/** `alarm` é o nível mais grave: o App Shell toca o som de alarme. */
export type NotificationLevel = "info" | "success" | "warning" | "error" | "alarm";

export interface Smart40Notification {
  /** Mesmo id substitui a notificação anterior; use para avisos que ficam enquanto uma condição dura. */
  id?: string;
  level: NotificationLevel;
  title: string;
  message?: string;
  /** Fica na tela até `dismissNotification(id)`; sem isso, some sozinha. Padrão: false. */
  persistent?: boolean;
  /** Toca som. Padrão: true para `alarm` e `error`, false para os demais. */
  sound?: boolean;
  /** Módulo que publicou (ex.: "ihm", "shell"). */
  source?: string;
}

export const NOTIFY_EVENT = "smart40-notify";
export const DISMISS_EVENT = "smart40-notify-dismiss";

/** Publica uma notificação para o operador. */
export function notify(notification: Smart40Notification): void {
  window.dispatchEvent(new CustomEvent(NOTIFY_EVENT, { detail: notification }));
}

/** Remove uma notificação persistente pelo id. */
export function dismissNotification(id: string): void {
  window.dispatchEvent(new CustomEvent(DISMISS_EVENT, { detail: id }));
}

/** Assina as notificações (o App Shell usa para mostrar). Retorna a função que cancela. */
export function onNotify(
  listener: (notification: Smart40Notification) => void,
  onDismiss?: (id: string) => void,
): () => void {
  const show = (e: Event) => listener((e as CustomEvent<Smart40Notification>).detail);
  const hide = (e: Event) => onDismiss?.((e as CustomEvent<string>).detail);
  window.addEventListener(NOTIFY_EVENT, show);
  window.addEventListener(DISMISS_EVENT, hide);
  return () => {
    window.removeEventListener(NOTIFY_EVENT, show);
    window.removeEventListener(DISMISS_EVENT, hide);
  };
}
