import { forwardRef, type CSSProperties, type MouseEvent, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { AnimatePresence, motion, useReducedMotion, type Transition } from "motion/react";

export { AnimatePresence };

const spring: Transition = { type: "spring", stiffness: 520, damping: 34, mass: 0.8 };
const quick: Transition = { duration: 0.12, ease: [0.4, 0, 1, 1] };

type BoxProps = { className?: string; style?: CSSProperties; children?: ReactNode; onClick?: (e: MouseEvent<HTMLDivElement>) => void; onContextMenu?: (e: MouseEvent<HTMLDivElement>) => void; role?: string; "aria-label"?: string; "data-testid"?: string; "aria-modal"?: boolean };

export const Backdrop = forwardRef<HTMLDivElement, BoxProps>(({ className = "", children, ...rest }, ref) => {
  const reduce = useReducedMotion();
  return (
    <motion.div ref={ref} className={`modal-backdrop m ${className}`} initial={{ opacity: reduce ? 1 : 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0, transition: quick }} transition={{ duration: 0.15 }} {...rest}>
      {children}
    </motion.div>
  );
});
Backdrop.displayName = "Backdrop";

export const PageBackdrop = (props: BoxProps) => createPortal(<Backdrop {...props} />, document.body);

export const ModalBox = forwardRef<HTMLDivElement, BoxProps>(({ className = "", children, style, ...rest }, ref) => {
  const reduce = useReducedMotion();
  return (
    <motion.div ref={ref} className={`m ${className}`} style={style} initial={reduce ? false : { opacity: 0, scale: 0.92 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0, scale: 0.95, transition: quick }} transition={spring} {...rest}>
      {children}
    </motion.div>
  );
});
ModalBox.displayName = "ModalBox";

export const Popout = forwardRef<HTMLDivElement, BoxProps & { origin?: string }>(({ className = "", children, style, origin = "top left", ...rest }, ref) => {
  const reduce = useReducedMotion();
  return (
    <motion.div ref={ref} className={`m ${className}`} style={{ transformOrigin: origin, ...style }} initial={reduce ? false : { opacity: 0, scale: 0.94 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0, scale: 0.96, transition: quick }} transition={{ type: "spring", stiffness: 700, damping: 38, mass: 0.7 }} {...rest}>
      {children}
    </motion.div>
  );
});
Popout.displayName = "Popout";

export const Rise = forwardRef<HTMLDivElement, BoxProps & { y?: number }>(({ className = "", children, style, y = 8, ...rest }, ref) => {
  const reduce = useReducedMotion();
  return (
    <motion.div ref={ref} className={`m ${className}`} style={style} initial={reduce ? false : { opacity: 0, y }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y, transition: quick }} transition={spring} {...rest}>
      {children}
    </motion.div>
  );
});
Rise.displayName = "Rise";
