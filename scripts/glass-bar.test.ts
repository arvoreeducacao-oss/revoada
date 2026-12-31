import assert from "node:assert/strict";
import { test } from "node:test";
import { lensAt, lensShape, moveLens, nearestSlot, reachableSlot, slotAt, type Lens } from "../apps/desktop/src/renderer/room/glass-bar/lens.ts";

const size = { width: 100, count: 3, calm: false };

const secondsToRest = (lens: Lens, held: boolean, limit = 3) => {
  let passed = 0;
  while (passed < limit) {
    passed += 1 / 60;
    if (moveLens(lens, 1 / 60, held)) return passed;
  }
  return Number.POSITIVE_INFINITY;
};

test("at rest the lens covers one place and hides only that one", () => {
  const { left, scaleX, scaleY, lift, from, to } = lensShape(lensAt(1), size);
  assert.deepEqual({ left, scaleX, scaleY, lift, from, to }, { left: 100, scaleX: 1, scaleY: 1, lift: 0, from: 100, to: 200 });
});

test("the lens grows under the finger and stays there while it is held", () => {
  const lens = lensAt(0);
  lens.lift.to = 1;
  assert.equal(secondsToRest(lens, true, 1), Number.POSITIVE_INFINITY);
  const { scaleX, scaleY } = lensShape(lens, size);
  assert.ok(Math.abs(scaleX - 1.26) < 0.01);
  assert.ok(Math.abs(scaleY - 1.44) < 0.01);
});

test("the lens rests on the chosen place in less than a second", () => {
  const lens = lensAt(0);
  lens.place.to = 2;
  assert.ok(secondsToRest(lens, false) < 1);
  assert.deepEqual(lens.place, { at: 2, speed: 0, to: 2 });
});

test("a frame that took too long does not make the lens leap", () => {
  const lens = lensAt(0);
  lens.place.to = 2;
  moveLens(lens, 5, false);
  assert.ok(lens.place.at < 2);
});

test("the lens keeps its size for a person who asks for less motion", () => {
  const lens = lensAt(0);
  lens.lift.at = 1;
  lens.place.speed = 20;
  const { scaleX, scaleY } = lensShape(lens, { ...size, calm: true });
  assert.deepEqual({ scaleX, scaleY }, { scaleX: 1, scaleY: 1 });
});

test("the lens follows the finger and never leaves the bar", () => {
  assert.equal(slotAt({ x: 164, left: 14, width: 100 }), 1);
  assert.ok(Math.abs(reachableSlot(5, 3) - 2.1) < 1e-9);
  assert.ok(Math.abs(reachableSlot(-3, 3) + 0.1) < 1e-9);
  assert.equal(nearestSlot(1.6, 3), 2);
  assert.equal(nearestSlot(9, 3), 2);
});
