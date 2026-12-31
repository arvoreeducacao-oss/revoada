import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { useDismiss } from "../lib/dismiss";
import { leftInside, topInside } from "../lib/screen-edges";
import { Popout } from "./Motion";

export const TileMenu = ({ x, y, openUp = false, onClose, children }: { x: number; y: number; openUp?: boolean; onClose: () => void; children: ReactNode }) => {
  const ref = useRef<HTMLDivElement>(null);
  const [position, setPosition] = useState({ left: x, top: y });
  const closeRef = useRef(onClose);
  closeRef.current = onClose;
  useDismiss(true, onClose, () => ref.current);

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const place = () => {
      const { offsetWidth: width, offsetHeight: height } = el;
      setPosition({ left: leftInside(x, width), top: topInside(openUp ? y - height : y, height) });
    };
    place();
    const observer = new ResizeObserver(place);
    observer.observe(el);
    return () => observer.disconnect();
  }, [x, y, openUp]);

  useEffect(() => {
    const close = () => closeRef.current();
    window.addEventListener("resize", close);
    return () => window.removeEventListener("resize", close);
  }, []);

  return createPortal(
    <Popout ref={ref} className="tile-menu" style={position} origin={`${openUp || y > window.innerHeight * 0.6 ? "bottom" : "top"} ${x > window.innerWidth * 0.6 ? "right" : "left"}`} onClick={(e) => e.stopPropagation()} onContextMenu={(e) => e.preventDefault()} data-testid="tile-menu">
      {children}
    </Popout>,
    document.body,
  );
};
