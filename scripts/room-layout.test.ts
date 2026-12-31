import assert from "node:assert/strict";
import { test } from "node:test";
import { arrange, remember, seatsInBubble, type Shape } from "../apps/desktop/src/renderer/room/layout.ts";

const person = (index: number): Shape => ({ id: `p${index}`, size: 96, label: 36, anchor: { x: 0.44, y: 0.5 } });
const people = (count: number) => Array.from({ length: count }, (_, index) => person(index));
const boxes = [
  { width: 760, height: 690 },
  { width: 344, height: 760 },
  { width: 390, height: 520 },
  { width: 1200, height: 420 },
];

const overlapsOf = (placed: ReturnType<typeof arrange>) =>
  placed.flatMap((a, i) => placed.slice(i + 1).filter((b) => Math.hypot(a.x - b.x, a.y - b.y) < (a.size + b.size) / 2 - 1).map((b) => `${a.id}/${b.id}`));

for (const box of boxes) {
  for (const count of [1, 2, 5, 9, 16, 28]) {
    test(`${count} people fit in ${box.width}x${box.height} without touching`, () => {
      const placed = arrange(people(count), box);
      assert.equal(placed.length, count);
      assert.deepEqual(overlapsOf(placed), []);
      for (const { x, y, size } of placed) {
        assert.ok(x - size / 2 >= -1 && x + size / 2 <= box.width + 1);
        assert.ok(y - size / 2 >= -1 && y + size / 2 <= box.height + 1);
      }
    });
  }
}

test("the same room always gets the same places", () => {
  const box = boxes[0]!;
  assert.deepEqual(arrange(people(7), box), arrange(people(7), box));
});

test("nobody jumps when one more person arrives", () => {
  const box = boxes[0]!;
  const before = arrange(people(5), box);
  const after = arrange(people(6), box, remember(before, people(5), box));
  for (const place of before) {
    const now = after.find(({ id }) => id === place.id)!;
    assert.ok(Math.hypot(now.x - place.x, now.y - place.y) < 160);
  }
});

test("everyone inside a bubble stays inside it and apart", () => {
  for (const count of [2, 3, 4, 5, 6, 7]) {
    const { size, at } = seatsInBubble(count, 214, 72);
    for (const [index, seat] of at.entries()) {
      assert.ok(Math.hypot(seat.x, seat.y) + size / 2 <= 107);
      for (const other of at.slice(index + 1)) assert.ok(Math.hypot(seat.x - other.x, seat.y - other.y) >= size - 1);
    }
  }
});
