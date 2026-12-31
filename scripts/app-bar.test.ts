import assert from "node:assert/strict";
import { test } from "node:test";
import { phoneBar } from "../apps/desktop/src/renderer/lib/app-bar.ts";

const outside = { tab: "room", here: false, unread: 0 } as const;
const ids = (bar: ReturnType<typeof phoneBar>) => bar.items.map((item) => item.id);

test("the places are the room and the talks, and More only inside the room", () => {
  assert.deepEqual(ids(phoneBar(outside)), ["room", "talks"]);
  assert.deepEqual(ids(phoneBar({ ...outside, here: true })), ["room", "talks", "more"]);
});

test("the mark follows the tab", () => {
  assert.equal(phoneBar(outside).active, "room");
  assert.equal(phoneBar({ ...outside, tab: "talks" }).active, "talks");
});

test("the count goes on the talks, and is left out when there is none", () => {
  assert.equal(phoneBar({ ...outside, unread: 3 }).items[1]!.badge, 3);
  assert.equal(phoneBar(outside).items.some((item) => "badge" in item), false);
});

test("the round button is the search everywhere", () => {
  for (const tab of ["room", "talks"] as const) for (const here of [false, true]) assert.equal(phoneBar({ ...outside, tab, here }).action.id, "search");
});

test("every icon is a drawing the app accepts", () => {
  const bars = [phoneBar(outside), phoneBar({ ...outside, here: true })];
  const icons = bars.flatMap((bar) => [bar.action.icon, ...bar.items.flatMap((item) => [item.icon, item.iconOn ?? item.icon])]);
  for (const icon of icons) {
    assert.match(icon, /^<svg [^>]*viewBox="0 0 256 256"[^>]*><path d="M[^"]+"\/><\/svg>$/);
    assert.ok(icon.length < 8000);
  }
});
