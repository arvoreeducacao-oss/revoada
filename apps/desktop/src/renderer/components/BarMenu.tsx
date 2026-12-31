import { useRef, type ReactNode } from "react";
import { useDismiss } from "../lib/dismiss";
import { Popout } from "./Motion";

export const BarMenu = ({ label, onClose, testId, className = "", children }: { label: string; onClose: () => void; testId: string; className?: string; children: ReactNode }) => {
  const ref = useRef<HTMLDivElement>(null);
  useDismiss(true, onClose, () => ref.current?.parentElement);
  return (
    <Popout ref={ref} className={`bar-menu ${className}`} origin="bottom center" role="dialog" aria-label={label} data-testid={testId}>
      {children}
    </Popout>
  );
};
