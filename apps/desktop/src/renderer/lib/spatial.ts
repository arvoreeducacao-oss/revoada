export interface SpatialPoint {
  x: number;
  y: number;
}

export type SpatialArrangement = "arc" | "line" | "grid";
export const SPATIAL_ARRANGEMENTS: SpatialArrangement[] = ["arc", "line", "grid"];

export const ROOM_HALF_METERS = 4;
export const ARC_RADIUS = 0.6;
export const SPATIAL_REF_DISTANCE = ARC_RADIUS * ROOM_HALF_METERS;
export const SPATIAL_ROLLOFF = 1.5;
export const SPATIAL_KEY_STEP = 0.1;
export const SPATIAL_BLEND = { min: 0, max: 100, step: 5, default: 100 };
export const SPATIAL_ROOM = { min: 16, max: 400, step: 16, default: 64 };

const ARC_MAX_DEGREES = 70;
const ARC_FIRST_PAIR_DEGREES = 45;
const ARC_DEGREES_PER_PERSON = 5;
const LINE_DEPTH = 0.5;
const LINE_FIRST_PAIR_HALF = 0.4;
const LINE_HALF_PER_PERSON = 0.1;
const LINE_MAX_HALF = 0.85;
const GRID_FAR = 0.85;
const GRID_NEAR = 0.35;
const GRID_MAX_SPACING = 0.6;
const GRID_MAX_HALF = 0.8;
const SIDE_THRESHOLD = 0.2;
const FAR_THRESHOLD = 0.7;

const clampUnit = (value: number) => (Number.isFinite(value) ? Math.min(1, Math.max(-1, value)) : 0);
const roundPoint = (value: number) => Math.round(value * 1000) / 1000;

export const clampToRoom = (point: SpatialPoint): SpatialPoint => ({ x: roundPoint(clampUnit(point.x)), y: roundPoint(clampUnit(point.y)) });

export const arcHalfAngle = (count: number) => (count <= 1 ? 0 : Math.min(ARC_MAX_DEGREES, ARC_FIRST_PAIR_DEGREES + ARC_DEGREES_PER_PERSON * (count - 2)));

export const arcSeats = (count: number): SpatialPoint[] => {
  if (count <= 0) return [];
  const half = arcHalfAngle(count);
  return Array.from({ length: count }, (_, index) => {
    const degrees = count === 1 ? 0 : -half + (2 * half * index) / (count - 1);
    const radians = (degrees * Math.PI) / 180;
    return clampToRoom({ x: ARC_RADIUS * Math.sin(radians), y: -ARC_RADIUS * Math.cos(radians) });
  });
};

export const lineSeats = (count: number): SpatialPoint[] => {
  if (count <= 0) return [];
  if (count === 1) return [{ x: 0, y: -LINE_DEPTH }];
  const half = Math.min(LINE_MAX_HALF, LINE_FIRST_PAIR_HALF + LINE_HALF_PER_PERSON * (count - 2));
  return Array.from({ length: count }, (_, index) => clampToRoom({ x: -half + (2 * half * index) / (count - 1), y: -LINE_DEPTH }));
};

export const gridSeats = (count: number): SpatialPoint[] => {
  if (count <= 0) return [];
  const columns = Math.ceil(Math.sqrt(count));
  const rows = Math.ceil(count / columns);
  const spacing = columns === 1 ? 0 : Math.min(GRID_MAX_SPACING, (2 * GRID_MAX_HALF) / (columns - 1));
  const seats: SpatialPoint[] = [];
  for (let row = 0; row < rows; row += 1) {
    const inRow = Math.min(columns, count - row * columns);
    const y = rows === 1 ? -ARC_RADIUS : -GRID_FAR + ((GRID_FAR - GRID_NEAR) * row) / (rows - 1);
    for (let column = 0; column < inRow; column += 1) seats.push(clampToRoom({ x: (column - (inRow - 1) / 2) * spacing, y }));
  }
  return seats;
};

const SEATS: Record<SpatialArrangement, (count: number) => SpatialPoint[]> = { arc: arcSeats, line: lineSeats, grid: gridSeats };

export const sanitizeArrangement = (value: unknown): SpatialArrangement => (SPATIAL_ARRANGEMENTS.includes(value as SpatialArrangement) ? (value as SpatialArrangement) : "arc");

export const layoutSpatial = (order: string[], saved: Record<string, SpatialPoint>, arrangement: SpatialArrangement = "arc"): Record<string, SpatialPoint> => {
  const unplaced = order.filter((identity) => !saved[identity]);
  const seats = SEATS[sanitizeArrangement(arrangement)](unplaced.length);
  const layout: Record<string, SpatialPoint> = {};
  for (const identity of order) {
    const manual = saved[identity];
    layout[identity] = manual ? clampToRoom(manual) : seats[unplaced.indexOf(identity)]!;
  }
  return layout;
};

export const placeByHand = (order: string[], saved: Record<string, SpatialPoint>, identity: string, point: SpatialPoint, arrangement: SpatialArrangement = "arc"): Record<string, SpatialPoint> => ({
  ...saved,
  ...layoutSpatial(order, saved, arrangement),
  [identity]: clampToRoom(point),
});

export const pannerPosition = (point: SpatialPoint) => ({ x: point.x * ROOM_HALF_METERS, y: 0, z: point.y * ROOM_HALF_METERS });

export const nudgePoint = (point: SpatialPoint, key: string): SpatialPoint | null => {
  const delta: Record<string, [number, number]> = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
  const step = delta[key];
  if (!step) return null;
  return clampToRoom({ x: point.x + step[0] * SPATIAL_KEY_STEP, y: point.y + step[1] * SPATIAL_KEY_STEP });
};

export const describePosition = (point: SpatialPoint) => {
  const side = point.x < -SIDE_THRESHOLD ? "à esquerda" : point.x > SIDE_THRESHOLD ? "à direita" : null;
  const depth = point.y < -SIDE_THRESHOLD ? "na frente" : point.y > SIDE_THRESHOLD ? "atrás" : null;
  const where = [depth, side].filter(Boolean).join(" e ") || "no meio";
  const far = Math.hypot(point.x, point.y) > FAR_THRESHOLD;
  return `${where}, ${far ? "longe" : "perto"}`;
};

const sanitizeRange = (value: unknown, range: { min: number; max: number; default: number }) =>
  typeof value === "number" && Number.isFinite(value) ? Math.min(range.max, Math.max(range.min, Math.round(value))) : range.default;

export const sanitizeBlend = (value: unknown) => sanitizeRange(value, SPATIAL_BLEND);

export const sanitizeRoomSize = (value: unknown) => sanitizeRange(value, SPATIAL_ROOM);

export const rolloffForRoom = (squareMeters: number) => (SPATIAL_ROLLOFF * Math.sqrt(sanitizeRoomSize(squareMeters))) / Math.sqrt(SPATIAL_ROOM.default);

export const blendGains = (percent: number, makeup: number) => {
  const wet = sanitizeBlend(percent) / 100;
  return { dry: 1 - wet, wet: wet * makeup };
};

export const sanitizeSavedPositions = (value: unknown): Record<string, SpatialPoint> => {
  if (!value || typeof value !== "object") return {};
  const positions: Record<string, SpatialPoint> = {};
  for (const [identity, point] of Object.entries(value as Record<string, unknown>)) {
    if (!point || typeof point !== "object") continue;
    const { x, y } = point as Record<string, unknown>;
    if (typeof x === "number" && typeof y === "number" && Number.isFinite(x) && Number.isFinite(y)) positions[identity] = clampToRoom({ x, y });
  }
  return positions;
};
