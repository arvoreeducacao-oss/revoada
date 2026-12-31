const EDGE = 8;

const inset = (name: "--safe-top" | "--safe-bottom") =>
  Number.parseFloat(getComputedStyle(document.documentElement).getPropertyValue(name)) || 0;

export const leftInside = (left: number, width: number) =>
  Math.max(EDGE, Math.min(left, window.innerWidth - width - EDGE));

export const topInside = (top: number, height: number) =>
  Math.max(inset("--safe-top") + EDGE, Math.min(top, window.innerHeight - inset("--safe-bottom") - height - EDGE));
