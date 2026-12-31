import assert from "node:assert/strict";
import { test } from "node:test";
import { createSpeechTally, handQueuePosition, handRaisedAtAfter, raisedHandsIn } from "../packages/shared/src/hand.ts";

const participant = (userId: string, channelId: string, handRaisedAt: number | null) => ({ userId, channelId, muted: false, deafened: false, camera: false, screen: false, handRaisedAt });

test("the queue follows the order the hands went up, only in the room asked for", () => {
  const participants = [participant("c", "room", 300), participant("a", "room", 100), participant("x", "other", 50), participant("b", "room", null), participant("d", "room", 200)];
  const hands = raisedHandsIn(participants, "room");
  assert.deepEqual(hands, ["a", "d", "c"]);
  assert.equal(handQueuePosition(hands, "d"), 2);
  assert.equal(handQueuePosition(hands, "b"), null);
});

test("a hand that stays up in the same room keeps its place in the queue", () => {
  assert.equal(handRaisedAtAfter(undefined, "room", true, 1000), 1000);
  assert.equal(handRaisedAtAfter({ channelId: "room", handRaisedAt: 500 }, "room", true, 1000), 500);
  assert.equal(handRaisedAtAfter({ channelId: "room", handRaisedAt: null }, "room", true, 1000), 1000);
});

test("lowering the hand or changing rooms takes the place away", () => {
  assert.equal(handRaisedAtAfter({ channelId: "room", handRaisedAt: 500 }, "room", false, 1000), null);
  assert.equal(handRaisedAtAfter({ channelId: "room", handRaisedAt: 500 }, "other", true, 1000), 1000);
});

test("speech adds up across pauses until it reaches the limit", () => {
  const tally = createSpeechTally(3000);
  assert.equal(tally.reached(true, 0), false);
  assert.equal(tally.reached(false, 1000), false);
  assert.equal(tally.reached(false, 5000), false);
  assert.equal(tally.reached(true, 6000), false);
  assert.equal(tally.reached(true, 7500), false);
  assert.equal(tally.reached(false, 8000), true);
});

test("silence never lowers the hand and reset starts over", () => {
  const tally = createSpeechTally(3000);
  assert.equal(tally.reached(false, 0), false);
  assert.equal(tally.reached(false, 60_000), false);
  tally.reached(true, 0);
  assert.equal(tally.reached(true, 2900), false);
  tally.reset();
  assert.equal(tally.reached(true, 3000), false);
  assert.equal(tally.reached(true, 6000), true);
});
