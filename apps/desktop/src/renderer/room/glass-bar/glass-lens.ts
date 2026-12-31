import {
  lensAt,
  lensShape,
  moveLens,
  nearestSlot,
  reachableSlot,
  settleLens,
  slotAt,
  type Lens,
  type LensItemShape,
} from "./lens";

export type GlassLens = { select: (index: number) => void; stop: () => void };

type Press = { id: number; from: number; moved: boolean; over: number };

const dragPx = 6;
const clickAfterMs = 400;
const clickAfterPx = 12;
const goesBackMs = 700;

const faceTransform = ({ x, scaleX, scaleY, skew }: LensItemShape) =>
  `translateX(${x}px) scale(${scaleX},${scaleY}) skewY(${skew}deg)`;

export function createGlassLens({
  nav,
  row,
  lens,
  faces,
  count,
  onPick,
}: {
  nav: HTMLElement;
  row: HTMLElement;
  lens: HTMLElement;
  faces: HTMLElement;
  count: number;
  onPick: (index: number) => void;
}): GlassLens {
  const calm = window.matchMedia("(prefers-reduced-motion: reduce)");
  const listening = new AbortController();
  let state: Lens | null = null;
  let current = 0;
  let width = 0;
  let press: Press | null = null;
  let released: { x: number; y: number } | null = null;
  let frame = 0;
  let before = 0;
  let clickTimer = 0;
  let backTimer = 0;

  const paint = () => {
    if (!state || width === 0) return;
    const shape = lensShape(state, { width, count, calm: calm.matches });
    lens.style.transform = `translate3d(${shape.left}px,0,0) scale(${shape.scaleX},${shape.scaleY})`;
    lens.style.setProperty("--lift", shape.lift.toFixed(3));
    lens.toggleAttribute("data-up", shape.lift > 0.02);
    faces.style.transform = `translateX(${-shape.left}px)`;
    shape.items.forEach((item, index) => {
      const face = faces.children[index];
      if (face instanceof HTMLElement) face.style.transform = faceTransform(item);
    });
    row.style.setProperty("--glass-from", `${shape.from}px`);
    row.style.setProperty("--glass-to", `${shape.to}px`);
  };

  const tick = (now: number) => {
    if (!state) return;
    const rests = moveLens(state, (now - before) / 1000, press !== null);
    before = now;
    paint();
    frame = rests ? 0 : requestAnimationFrame(tick);
  };

  const run = () => {
    if (!state || frame !== 0) return;
    if (calm.matches || width === 0) {
      settleLens(state);
      paint();
      return;
    }
    before = performance.now();
    frame = requestAnimationFrame(tick);
  };

  const measure = () => {
    width = row.clientWidth / count;
    lens.style.width = `${width}px`;
    lens.style.height = `${row.clientHeight}px`;
    faces.style.width = `${width * count}px`;
    paint();
  };

  const follow = (x: number) => {
    if (!state || !press) return;
    const at = slotAt({ x, left: row.getBoundingClientRect().left, width });
    const over = nearestSlot(at, count);
    state.place.to = reachableSlot(at, count);
    press.over = over;
    run();
  };

  const release = (chosen: boolean, { clientX, clientY }: PointerEvent) => {
    if (!state || !press) return;
    const { over, moved } = press;
    press = null;
    state.lift.to = 0;
    state.place.to = chosen ? over : current;
    released = { x: clientX, y: clientY };
    window.clearTimeout(clickTimer);
    clickTimer = window.setTimeout(() => {
      released = null;
    }, clickAfterMs);
    window.clearTimeout(backTimer);
    backTimer = window.setTimeout(() => {
      if (!state || press) return;
      state.place.to = current;
      run();
    }, goesBackMs);
    if (chosen && (!moved || over !== current)) onPick(over);
    run();
  };

  const { signal } = listening;
  nav.addEventListener(
    "pointerdown",
    (event) => {
      if (!state || width === 0 || press || !event.isPrimary || event.button !== 0) return;
      if (event.metaKey || event.ctrlKey || event.shiftKey) return;
      released = null;
      press = { id: event.pointerId, from: event.clientX, moved: false, over: current };
      state.lift.to = 1;
      follow(event.clientX);
    },
    { signal },
  );
  nav.addEventListener(
    "pointermove",
    (event) => {
      if (event.pointerId !== press?.id) return;
      if (!press.moved && Math.abs(event.clientX - press.from) > dragPx) {
        press.moved = true;
        nav.setPointerCapture(event.pointerId);
      }
      if (press.moved) follow(event.clientX);
    },
    { signal },
  );
  window.addEventListener("pointerup", (event) => event.pointerId === press?.id && release(true, event), { signal });
  window.addEventListener("pointercancel", (event) => event.pointerId === press?.id && release(false, event), { signal });
  nav.addEventListener("dragstart", (event) => event.preventDefault(), { signal });
  nav.addEventListener("contextmenu", (event) => press && event.preventDefault(), { signal });
  window.addEventListener(
    "click",
    (event) => {
      if (!released) return;
      const isTheSameTouch = Math.hypot(event.clientX - released.x, event.clientY - released.y) <= clickAfterPx;
      released = null;
      if (!isTheSameTouch) return;
      event.preventDefault();
      event.stopPropagation();
    },
    { capture: true, signal },
  );

  const sized = new ResizeObserver(measure);
  sized.observe(row);
  measure();

  return {
    select: (index) => {
      current = index;
      if (!state) {
        state = lensAt(index);
        paint();
      } else if (!press) {
        state.place.to = index;
        run();
      }
    },
    stop: () => {
      listening.abort();
      sized.disconnect();
      cancelAnimationFrame(frame);
      window.clearTimeout(clickTimer);
      window.clearTimeout(backTimer);
    },
  };
}
