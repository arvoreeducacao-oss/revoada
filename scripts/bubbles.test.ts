import assert from "node:assert/strict";
import { test } from "node:test";
import { BUBBLES_PER_PERSON, BUBBLE_GUESTS_MAX, bubbleName, canEnterBubble, canOpenBubble, cleanGuests, homeRoomOf, listNames } from "../packages/shared/src/bubble.ts";
import { DEFAULT_AWAY_ROOM } from "../packages/shared/src/away.ts";
import type { Channel } from "../packages/shared/src/index.ts";

const nobody = { inside: new Set<string>(), admitted: new Set<string>(), invited: new Set<string>() };
const room = (id: string, name: string, position: number, extra: Partial<Channel> = {}): Channel => ({ id, name, kind: "voice", position, userLimit: null, ...extra });

test("an open bubble lets anyone in", () => {
  assert.equal(canEnterBubble({ locked: false }, "ana", nobody), true);
});

test("a locked bubble only takes who is inside, was admitted or was invited", () => {
  assert.equal(canEnterBubble({ locked: true }, "ana", nobody), false);
  assert.equal(canEnterBubble({ locked: true }, "ana", { ...nobody, inside: new Set(["ana"]) }), true);
  assert.equal(canEnterBubble({ locked: true }, "ana", { ...nobody, admitted: new Set(["ana"]) }), true);
  assert.equal(canEnterBubble({ locked: true }, "ana", { ...nobody, invited: new Set(["ana"]) }), true);
});

test("a person can only keep a few bubbles open at once", () => {
  const mine = Array.from({ length: BUBBLES_PER_PERSON }, (_, i) => room(`b${i}`, "Bolha de Ana", 0, { bubble: { hostChannelId: "one", createdBy: "ana", locked: false } }));
  assert.equal(canOpenBubble(mine, "ana"), false);
  assert.equal(canOpenBubble(mine.slice(1), "ana"), true);
  assert.equal(canOpenBubble(mine, "bia"), true);
});

test("the home room is the first voice room, never a bubble or the away room", () => {
  const away = room("away", DEFAULT_AWAY_ROOM.name, 0);
  const bubble = room("bubble", "Bolha de Ana", 0, { bubble: { hostChannelId: "one", createdBy: "ana", locked: false } });
  assert.equal(homeRoomOf([bubble, away, room("two", "Sala 2", 2), room("one", "Sala 1", 1)], DEFAULT_AWAY_ROOM)?.id, "one");
  assert.equal(homeRoomOf([away, bubble], DEFAULT_AWAY_ROOM), null);
});

test("guests are real people, without repeats and without who is inviting", () => {
  const exists = (id: string) => id !== "ghost";
  assert.deepEqual(cleanGuests(["bia", "bia", "ana", "ghost", 7, null], "ana", exists), ["bia"]);
  assert.deepEqual(cleanGuests("bia", "ana", exists), []);
  assert.equal(cleanGuests(Array.from({ length: 50 }, (_, i) => `p${i}`), "ana", exists).length, BUBBLE_GUESTS_MAX);
});

test("names read as a person would say them", () => {
  assert.equal(bubbleName("Ana Souza"), "Bolha de Ana");
  assert.equal(listNames(["Ana"]), "Ana");
  assert.equal(listNames(["Ana", "Bia", "Caio"]), "Ana, Bia e Caio");
  assert.equal(listNames([]), "");
});
