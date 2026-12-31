import { useEffect, useRef } from "react";

export const useDismiss = (active: boolean, onClose: () => void, within: () => HTMLElement | null | undefined, except?: (target: Element | null) => boolean) => {
  const closeRef = useRef(onClose);
  const withinRef = useRef(within);
  const exceptRef = useRef(except);
  closeRef.current = onClose;
  withinRef.current = within;
  exceptRef.current = except;

  useEffect(() => {
    if (!active) return;
    const opener = document.activeElement instanceof HTMLElement && document.activeElement !== document.body ? document.activeElement : null;
    const onPointerDown = (event: PointerEvent) => {
      const boundary = withinRef.current();
      const target = event.target instanceof Element ? event.target : null;
      if (exceptRef.current?.(target)) return;
      if (boundary && !boundary.contains(event.target as Node)) closeRef.current();
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      const focusWasInside = withinRef.current()?.contains(document.activeElement) ?? false;
      closeRef.current();
      if (focusWasInside && opener?.isConnected) opener.focus({ preventScroll: true });
    };
    window.addEventListener("pointerdown", onPointerDown);
    window.addEventListener("keydown", onKeyDown);
    return () => {
      window.removeEventListener("pointerdown", onPointerDown);
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [active]);
};
