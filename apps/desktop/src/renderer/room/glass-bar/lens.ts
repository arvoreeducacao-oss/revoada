export type Spring = { at: number; speed: number; to: number };
export type Lens = { place: Spring; lift: Spring };
export type LensItemShape = { x: number; scaleX: number; scaleY: number; skew: number };
export type LensShape = {
  left: number;
  scaleX: number;
  scaleY: number;
  lift: number;
  from: number;
  to: number;
  items: LensItemShape[];
};

type Pull = { stiffness: number; damping: number };

const step = 1 / 240;
const longestFrame = 0.05;
const overshoot = 0.1;
const underFinger: Pull = { stiffness: 900, damping: 52 };
const onItsOwn: Pull = { stiffness: 420, damping: 30 };
const rising: Pull = { stiffness: 380, damping: 24 };

const clamp = (value: number, least: number, most: number) => Math.min(most, Math.max(least, value));

function advance(spring: Spring, { stiffness, damping }: Pull): void {
  spring.speed += ((spring.to - spring.at) * stiffness - spring.speed * damping) * step;
  spring.at += spring.speed * step;
}

const still = ({ at, speed, to }: Spring) => Math.abs(to - at) < 0.001 && Math.abs(speed) < 0.01;

export function lensAt(index: number): Lens {
  return { place: { at: index, speed: 0, to: index }, lift: { at: 0, speed: 0, to: 0 } };
}

export function settleLens({ place, lift }: Lens): void {
  Object.assign(place, { at: place.to, speed: 0 });
  Object.assign(lift, { at: lift.to, speed: 0 });
}

export function moveLens(lens: Lens, seconds: number, held: boolean): boolean {
  const { place, lift } = lens;
  for (let passed = 0; passed < Math.min(longestFrame, seconds); passed += step) {
    advance(place, held ? underFinger : onItsOwn);
    advance(lift, rising);
  }
  const rests = !held && still(place) && still(lift);
  if (rests) settleLens(lens);
  return rests;
}

export function slotAt(input: { x: number; left: number; width: number }): number {
  return (input.x - input.left) / input.width - 0.5;
}

export function nearestSlot(at: number, count: number): number {
  return clamp(Math.round(at), 0, count - 1);
}

export function reachableSlot(at: number, count: number): number {
  return clamp(at, -overshoot, count - 1 + overshoot);
}

export function lensShape({ place, lift }: Lens, size: { width: number; count: number; calm: boolean }): LensShape {
  const { width, count, calm } = size;
  const grown = calm ? 0 : lift.at;
  const raised = clamp(lift.at, 0, 1);
  const bend = clamp(grown, 0, 1);
  const stretch = calm ? 0 : clamp(Math.abs(place.speed) * 0.028, 0, 0.22) * raised;
  const scaleX = 1 + grown * 0.26 + stretch;
  const scaleY = 1 + grown * 0.44 - stretch * 0.5;
  const left = place.at * width;
  const center = left + width / 2;
  const items = Array.from({ length: count }, (_, index) => {
    const off = index - place.at;
    const edge = clamp(Math.abs(off) * 1.15, 0, 1) ** 1.6 * bend;
    return {
      x: -off * width * 0.16 * edge,
      scaleX: (1 - 0.06 * bend) * (1 - 0.5 * edge),
      scaleY: 1 - 0.16 * bend + 0.24 * edge,
      skew: off * 14 * edge,
    };
  });
  return {
    left,
    scaleX,
    scaleY,
    lift: raised,
    from: center - (width * scaleX) / 2,
    to: center + (width * scaleX) / 2,
    items,
  };
}
