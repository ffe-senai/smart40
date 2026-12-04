import { useLayoutEffect, useRef } from "react";
import { adoptUiKitStyles } from "./styles.js";

/** Ref para a raiz do componente: injeta o CSS do ui-kit no document ou shadow root onde ele montou. */
export function useUiKitStyles<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  useLayoutEffect(() => {
    const root = ref.current?.getRootNode();
    if (root && (root.nodeType === 9 || root.nodeType === 11)) adoptUiKitStyles(root as Document | ShadowRoot);
  });
  return ref;
}
