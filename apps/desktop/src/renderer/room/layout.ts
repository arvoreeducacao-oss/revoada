export interface Point {
  x: number;
  y: number;
}

export interface Shape {
  id: string;
  size: number;
  label: number;
  anchor: Point;
}

export interface Placed extends Point {
  id: string;
  size: number;
}

export interface Box {
  width: number;
  height: number;
}

const GAP = 18;
const FILL = 0.6;
const SCALE_MIN = 0.42;
const SCALE_MAX = 1.18;
const SHRINK = 0.92;
const SHRINK_ROUNDS = 9;
const SETTLE_STEPS = 220;
const FREE_STEPS = 90;
const PULL = 0.012;
const SPOTS = 72;
const SPREAD_MAX = 1.3;
const SPREAD_STEP = 0.05;
const GOLDEN_ANGLE = Math.PI * (3 - Math.sqrt(5));

const clamp = (value: number, min: number, max: number) => (max < min ? (min + max) / 2 : Math.min(max, Math.max(min, value)));

interface Body extends Point {
  id: string;
  radius: number;
  size: number;
  label: number;
  anchor: Point;
}

const scaleFor = (shapes: Shape[], box: Box) => {
  const area = shapes.reduce((sum, { size, label }) => sum + (size + GAP) * (size + label + GAP), 0);
  return clamp(Math.sqrt((FILL * box.width * box.height) / Math.max(1, area)), SCALE_MIN, SCALE_MAX);
};

const spots = (box: Box): Point[] =>
  Array.from({ length: SPOTS }, (_, index) => {
    const reach = Math.sqrt((index + 0.5) / SPOTS) / 2;
    const angle = index * GOLDEN_ANGLE;
    return { x: box.width * (0.5 + reach * Math.cos(angle)), y: box.height * (0.5 + reach * Math.sin(angle)) };
  });

const keepInside = (body: Body, box: Box) => {
  body.x = clamp(body.x, body.radius, box.width - body.radius);
  body.y = clamp(body.y, body.radius, box.height - body.radius);
};

const freeSpot = (body: Body, placed: Body[], box: Box): Point => {
  const target = { x: body.anchor.x * box.width, y: body.anchor.y * box.height };
  let best = target;
  let bestScore = -Infinity;
  for (const spot of [target, ...spots(box)]) {
    const room = Math.min(0, ...placed.map((other) => Math.hypot(spot.x - other.x, spot.y - other.y) - other.radius - body.radius));
    const score = room * 4 - Math.hypot(spot.x - target.x, spot.y - target.y);
    if (score <= bestScore) continue;
    bestScore = score;
    best = spot;
  }
  return best;
};

const separate = (bodies: Body[], box: Box) => {
  let worst = 0;
  for (let i = 0; i < bodies.length; i += 1) {
    for (let j = i + 1; j < bodies.length; j += 1) {
      const a = bodies[i]!;
      const b = bodies[j]!;
      const dx = b.x - a.x || 0.01 * (j - i);
      const dy = b.y - a.y || 0.01;
      const distance = Math.hypot(dx, dy);
      const overlap = a.radius + b.radius - distance;
      if (overlap <= 0) continue;
      worst = Math.max(worst, overlap);
      const push = overlap / 2 / distance;
      a.x -= dx * push;
      a.y -= dy * push;
      b.x += dx * push;
      b.y += dy * push;
    }
  }
  for (const body of bodies) keepInside(body, box);
  return worst;
};

const settle = (shapes: Shape[], box: Box, scale: number, previous: ReadonlyMap<string, Point>) => {
  const bodies: Body[] = [];
  const bodyOf = ({ id, size, label, anchor }: Shape): Body => ({ id, size: size * scale, label, anchor, radius: (size * scale + label + GAP * scale) / 2, x: 0, y: 0 });
  const known = shapes.filter((shape) => previous.has(shape.id));
  const fresh = shapes.filter((shape) => !previous.has(shape.id));
  for (const shape of known) {
    const at = previous.get(shape.id)!;
    bodies.push({ ...bodyOf(shape), x: at.x * box.width, y: at.y * box.height });
  }
  for (const shape of fresh) {
    const body = bodyOf(shape);
    bodies.push({ ...body, ...freeSpot(body, bodies, box) });
  }
  for (let step = 0; step < SETTLE_STEPS; step += 1) {
    for (const body of bodies) {
      body.x += (body.anchor.x * box.width - body.x) * PULL;
      body.y += (body.anchor.y * box.height - body.y) * PULL;
    }
    separate(bodies, box);
  }
  let worst = 0;
  for (let step = 0; step < FREE_STEPS; step += 1) worst = separate(bodies, box);
  return { bodies, worst };
};

const spread = (bodies: Body[], axis: "x" | "y", length: number) => {
  const centres = bodies.map((body) => body[axis]);
  const middle = (Math.min(...centres) + Math.max(...centres)) / 2;
  for (let factor = SPREAD_MAX; factor > 1; factor -= SPREAD_STEP) {
    const apart = centres.map((centre) => middle + (centre - middle) * factor);
    const low = Math.min(...apart.map((centre, index) => centre - bodies[index]!.radius));
    const high = Math.max(...apart.map((centre, index) => centre + bodies[index]!.radius));
    if (high - low > length) continue;
    const shift = clamp(0, -low, length - high);
    bodies.forEach((body, index) => {
      body[axis] = apart[index]! + shift;
    });
    return;
  }
};

export const arrange = (shapes: Shape[], box: Box, previous: ReadonlyMap<string, Point> = new Map()): Placed[] => {
  if (shapes.length === 0 || box.width <= 0 || box.height <= 0) return [];
  let scale = scaleFor(shapes, box);
  let result = settle(shapes, box, scale, previous);
  for (let round = 0; round < SHRINK_ROUNDS && result.worst > GAP * scale * 0.6; round += 1) {
    scale *= SHRINK;
    result = settle(shapes, box, scale, previous);
  }
  spread(result.bodies, "x", box.width);
  spread(result.bodies, "y", box.height);
  const byId = new Map(result.bodies.map((body) => [body.id, body]));
  return shapes.map(({ id }) => {
    const body = byId.get(id)!;
    return { id, x: body.x, y: body.y - body.label / 2, size: body.size };
  });
};

export const remember = (placed: Placed[], shapes: Shape[], box: Box): Map<string, Point> => {
  const labels = new Map(shapes.map((shape) => [shape.id, { size: shape.size, label: shape.label }]));
  return new Map(
    placed.map(({ id, x, y, size }) => {
      const shape = labels.get(id)!;
      return [id, { x: x / box.width, y: (y + shape.label / 2) / box.height }];
    }),
  );
};

const VACANT_MAX = 232;
const VACANT_MIN = 64;
const VACANT_AIR = 24;
const VACANT_TEXT = 48;
const VACANT_GAP = 20;
const SHORT_STAGE = 300;
const TOUCH_MIN = 44;
const AROUND = [
  { x: -0.74, y: -0.42, size: 0.32 },
  { x: 0.72, y: -0.52, size: 0.28 },
  { x: 0.78, y: 0.16, size: 0.34 },
  { x: -0.8, y: 0.24, size: 0.26 },
  { x: 0.08, y: -0.78, size: 0.22 },
];

export interface Glass {
  centre: Placed | null;
  around: Placed[];
  textTop: number;
}

export const glassIn = (box: Box): Glass => {
  const short = box.height < SHORT_STAGE;
  const size = Math.min(box.width * 0.5, box.height * (short ? 0.5 : 0.42), VACANT_MAX);
  if (size < VACANT_MIN) return { centre: null, around: [], textTop: VACANT_AIR + (box.height - VACANT_AIR - VACANT_TEXT) / 2 };
  const top = VACANT_AIR + (box.height - VACANT_AIR - size - VACANT_GAP - VACANT_TEXT) / 2;
  const centre = { id: "centre", x: box.width / 2, y: top + size / 2, size };
  const spread = Math.min(1.5, Math.max(1, box.width / (size * 2)));
  const around = short ? [] : AROUND.map((spot, index) => ({ id: `around-${index}`, x: centre.x + spot.x * size * spread, y: centre.y + spot.y * size, size: Math.max(TOUCH_MIN, spot.size * size) }));
  return { centre, around, textTop: top + size + VACANT_GAP };
};

export const takeGlass = ({ centre, around }: Glass, placed: Placed[], centreId: string | null): Map<string, Placed> => {
  const taken = new Map<string, Placed>();
  let free = centre ? [centre, ...around] : around;
  let waiting = placed;
  const give = (spot: Placed, disc: Placed) => {
    taken.set(spot.id, disc);
    free = free.filter((other) => other !== disc);
    waiting = waiting.filter((other) => other !== spot);
  };
  const first = placed.find((spot) => spot.id === centreId);
  if (first && centre) give(first, centre);
  while (free.length > 0 && waiting.length > 0) {
    const pairs = waiting.flatMap((spot) => free.map((disc) => ({ spot, disc, gap: Math.hypot(spot.x - disc.x, spot.y - disc.y) })));
    const nearest = pairs.reduce((best, pair) => (pair.gap < best.gap ? pair : best));
    give(nearest.spot, nearest.disc);
  }
  return taken;
};

const ringRatio = (count: number) => Math.sin(Math.PI / count) / (1 + Math.sin(Math.PI / count));
export const BUBBLE_SEATS_MAX = 7;

export const seatsInBubble = (count: number, diameter: number, avatarMax: number, { fill = 0.74, air = 1.25 }: { fill?: number; air?: number } = {}): { size: number; at: Point[] } => {
  const radius = diameter / 2;
  if (count <= 1) return { size: Math.min(avatarMax, diameter * 0.54), at: [{ x: 0, y: 0 }] };
  const ratio = ringRatio(count);
  const size = Math.min(avatarMax, ratio * diameter * fill);
  const ring = Math.min(radius - size / 2 - radius * 0.08, (size / 2 / Math.sin(Math.PI / count)) * air);
  const start = count === 2 ? Math.PI : count === 3 ? -Math.PI * 0.83 : -Math.PI / 2;
  return { size, at: Array.from({ length: count }, (_, index) => ({ x: ring * Math.cos(start + (index * 2 * Math.PI) / count), y: ring * Math.sin(start + (index * 2 * Math.PI) / count) })) };
};

export const bubbleSize = (count: number) => (count <= 1 ? 112 : count === 2 ? 178 : count === 3 ? 214 : count === 4 ? 230 : 250);
