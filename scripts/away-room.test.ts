import assert from "node:assert/strict";
import { test } from "node:test";
import { AWAY_MOVE_MS, DEFAULT_AWAY_ROOM, awayMinutes, isAway, isAwayRoom } from "../packages/shared/src/away.ts";

const LOUNGE = { name: "Café da Manhã", label: "Café" };

test("only who has the microphone and the sound off is away", () => {
  assert.equal(isAway({ muted: true, deafened: true }), true);
  assert.equal(isAway({ muted: true, deafened: false }), false);
  assert.equal(isAway({ muted: false, deafened: false }), false);
});

test("the away room is found by its name, whatever the case, the accents and the spaces", () => {
  assert.equal(isAwayRoom({ name: "Café da Manhã", kind: "voice" }, LOUNGE), true);
  assert.equal(isAwayRoom({ name: "  cafe da manha ", kind: "voice" }, LOUNGE), true);
  assert.equal(isAwayRoom({ name: "Café da Manhã", kind: "text" }, LOUNGE), false);
  assert.equal(isAwayRoom({ name: "Café", kind: "voice" }, LOUNGE), false);
  assert.equal(isAwayRoom({ name: "Café da Manhã", kind: "voice" }, DEFAULT_AWAY_ROOM), false);
});

test("the wait is five minutes", () => {
  assert.equal(AWAY_MOVE_MS, 300_000);
  assert.equal(awayMinutes(), 5);
});
