import assert from "node:assert/strict";
import { readdirSync } from "node:fs";
import { test } from "node:test";
import { APP_SOUNDS, MELODY_COUNT, anyWellnessSound, melodyOf, wellnessSoundsIn } from "../packages/shared/src/index.ts";

const files = readdirSync(new URL("../apps/desktop/src/renderer/public/ui-sounds", import.meta.url)).map((name) => name.replace(/\.mp3$/, ""));
const melodies = Array.from({ length: MELODY_COUNT }, (_, melody) => [melodyOf("enter", { melody }), melodyOf("leave", { melody })]).flat();

test("every sound the app plays has a file, and no file is left over", () => {
  assert.deepEqual([...files].sort(), [...APP_SOUNDS, ...melodies].sort());
});

test("each person keeps one melody, and the last one is followed by the first", () => {
  assert.equal(melodyOf("enter", { melody: 0 }), "enter-1");
  assert.equal(melodyOf("leave", { melody: MELODY_COUNT - 1 }), `leave-${MELODY_COUNT}`);
  assert.equal(melodyOf("enter", { melody: MELODY_COUNT }), "enter-1");
});

test("someone the app does not know yet still gets a melody", () => {
  assert.equal(melodyOf("enter", undefined), "enter-1");
});

test("the host can bring its own reminder sounds in a folder", () => {
  const sounds = wellnessSoundsIn(["water_hello.mp3", "stretch-up.mp3", "notes.txt", "../water_x.mp3", "water.mp3", "coffee_1.mp3"]);
  assert.deepEqual(sounds, { water: ["water_hello"], stretch: ["stretch-up"], gratitude: [] });
  assert.equal(anyWellnessSound(sounds, "water"), "water_hello");
  assert.equal(anyWellnessSound(sounds, "gratitude"), null);
});
