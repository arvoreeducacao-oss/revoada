import assert from "node:assert/strict";
import { test } from "node:test";
import { ARC_RADIUS, SPATIAL_ROLLOFF, arcSeats, blendGains, gridSeats, lineSeats, sanitizeArrangement, clampToRoom, describePosition, layoutSpatial, nudgePoint, pannerPosition, placeByHand, rolloffForRoom, sanitizeBlend, sanitizeRoomSize, sanitizeSavedPositions } from "../apps/desktop/src/renderer/lib/spatial.ts";

test("one other person sits straight ahead, so the call sounds the same as without spatial audio", () => {
  assert.deepEqual(arcSeats(1), [{ x: 0, y: -ARC_RADIUS }]);
});

test("two people split left and right, in the order of the tiles", () => {
  const [first, second] = arcSeats(2);
  assert.ok(first!.x < 0, "the first tile is heard on the left");
  assert.ok(second!.x > 0, "the second tile is heard on the right");
  assert.equal(first!.y, second!.y);
  assert.ok(first!.y < 0, "everybody stays in front of the listener");
});

test("the arc opens with more people but never past 70 degrees", () => {
  const seats = arcSeats(12);
  const angles = seats.map((seat) => (Math.atan2(seat.x, -seat.y) * 180) / Math.PI);
  assert.ok(Math.abs(angles[0]! + 70) < 0.5);
  assert.ok(Math.abs(angles[11]! - 70) < 0.5);
  for (let i = 1; i < angles.length; i += 1) assert.ok(angles[i]! > angles[i - 1]!, "seats go from left to right");
  for (const seat of seats) assert.ok(Math.abs(Math.hypot(seat.x, seat.y) - ARC_RADIUS) < 0.01, "everyone on the arc is at the same distance");
});

test("a person you dragged keeps the spot, and the others share the arc", () => {
  const layout = layoutSpatial(["ana", "bia", "caio"], { bia: { x: 0.9, y: 0.9 } });
  assert.deepEqual(layout.bia, { x: 0.9, y: 0.9 });
  assert.ok(layout.ana!.x < 0);
  assert.ok(layout.caio!.x > 0);
});

test("dragging one person never moves the others", () => {
  const order = ["ana", "bia", "caio"];
  const before = layoutSpatial(order, {});
  const saved = placeByHand(order, { duda: { x: 0.1, y: 0.1 } }, "bia", { x: -0.9, y: 0.8 });
  const after = layoutSpatial(order, saved);
  assert.deepEqual(after.ana, before.ana);
  assert.deepEqual(after.caio, before.caio);
  assert.deepEqual(after.bia, { x: -0.9, y: 0.8 });
  assert.deepEqual(saved.duda, { x: 0.1, y: 0.1 }, "people from other calls keep their spot");
});

test("positions stay inside the room", () => {
  assert.deepEqual(clampToRoom({ x: 3, y: -7 }), { x: 1, y: -1 });
  assert.deepEqual(clampToRoom({ x: Number.NaN, y: 0.25 }), { x: 0, y: 0.25 });
  assert.deepEqual(nudgePoint({ x: 0.95, y: 0 }, "ArrowRight"), { x: 1, y: 0 });
  assert.deepEqual(nudgePoint({ x: 0, y: 0 }, "ArrowUp"), { x: 0, y: -0.1 });
  assert.equal(nudgePoint({ x: 0, y: 0 }, "Enter"), null);
});

test("the top of the map is in front of the listener and the left is the left ear", () => {
  const front = pannerPosition({ x: 0, y: -1 });
  assert.ok(front.z < 0, "Web Audio listeners face negative z");
  const left = pannerPosition({ x: -1, y: 0 });
  assert.ok(left.x < 0);
});

test("the position reads well for screen readers", () => {
  assert.equal(describePosition({ x: -0.5, y: -0.5 }), "na frente e à esquerda, longe");
  assert.equal(describePosition({ x: 0, y: -0.5 }), "na frente, perto");
  assert.equal(describePosition({ x: 0.05, y: 0.05 }), "no meio, perto");
  assert.equal(describePosition({ x: 0.9, y: 0.1 }), "à direita, longe");
});

test("broken saved positions are dropped instead of breaking the call", () => {
  assert.deepEqual(sanitizeSavedPositions({ ana: { x: 0.2, y: -0.3 }, bia: { x: "a", y: 1 }, caio: null, duda: { x: 5, y: 0 } }), { ana: { x: 0.2, y: -0.3 }, duda: { x: 1, y: 0 } });
  assert.deepEqual(sanitizeSavedPositions("nope"), {});
});

test("the default room keeps the falloff of the first version, and a bigger room makes far voices quieter", () => {
  assert.equal(rolloffForRoom(64), SPATIAL_ROLLOFF);
  assert.ok(rolloffForRoom(16) < rolloffForRoom(64));
  assert.ok(rolloffForRoom(400) > rolloffForRoom(64));
  assert.equal(rolloffForRoom(10_000), rolloffForRoom(400), "out of range sizes are clamped");
});

test("the mix goes from the plain voice to the fully spatial voice", () => {
  assert.deepEqual(blendGains(100, 1.4), { dry: 0, wet: 1.4 });
  assert.deepEqual(blendGains(0, 1.4), { dry: 1, wet: 0 });
  const half = blendGains(50, 2);
  assert.equal(half.dry, 0.5);
  assert.equal(half.wet, 1);
});

test("broken mix and room values fall back to the defaults", () => {
  assert.equal(sanitizeBlend("x"), 100);
  assert.equal(sanitizeBlend(140), 100);
  assert.equal(sanitizeBlend(-3), 0);
  assert.equal(sanitizeRoomSize(undefined), 64);
  assert.equal(sanitizeRoomSize(1), 16);
});

test("the line puts everyone at the same depth, from left to right", () => {
  assert.deepEqual(lineSeats(1), [{ x: 0, y: -0.5 }]);
  const seats = lineSeats(4);
  assert.ok(seats.every((seat) => seat.y === -0.5));
  for (let i = 1; i < seats.length; i += 1) assert.ok(seats[i]!.x > seats[i - 1]!.x);
  assert.ok(lineSeats(20).every((seat) => Math.abs(seat.x) <= 0.85), "a long line stays inside the room");
});

test("the grid fills rows from the back, centers the last row and stays in front", () => {
  const seats = gridSeats(5);
  assert.equal(seats.length, 5);
  const rows = [...new Set(seats.map((seat) => seat.y))];
  assert.equal(rows.length, 2);
  assert.ok(rows[0]! < rows[1]!, "the first row is the farther one");
  const lastRow = seats.filter((seat) => seat.y === rows[1]);
  assert.equal(lastRow.length, 2);
  assert.ok(Math.abs(lastRow[0]!.x + lastRow[1]!.x) < 1e-9, "the shorter row is centered");
  assert.ok(gridSeats(16).every((seat) => seat.y < 0 && Math.abs(seat.x) <= 0.8));
  assert.deepEqual(gridSeats(1), [{ x: 0, y: -ARC_RADIUS }]);
});

test("the chosen arrangement places whoever was never dragged", () => {
  const order = ["ana", "bia"];
  assert.deepEqual(layoutSpatial(order, {}, "line"), { ana: lineSeats(2)[0], bia: lineSeats(2)[1] });
  assert.deepEqual(layoutSpatial(order, {}, "grid"), { ana: gridSeats(2)[0], bia: gridSeats(2)[1] });
  const free = placeByHand(order, {}, "ana", { x: 0.9, y: 0.9 }, "line");
  assert.deepEqual(free.bia, lineSeats(2)[1], "dragging freezes the others where the arrangement put them");
  assert.deepEqual(layoutSpatial([...order, "caio"], free, "line").caio, lineSeats(1)[0], "a newcomer joins the chosen arrangement");
});

test("an unknown arrangement falls back to the arc", () => {
  assert.equal(sanitizeArrangement("spiral"), "arc");
  assert.equal(sanitizeArrangement("grid"), "grid");
});
