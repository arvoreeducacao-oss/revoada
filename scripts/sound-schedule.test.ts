import assert from "node:assert/strict";
import { test } from "node:test";
import { ringTimeOn, ringsAt, saoPauloClock, type SoundSchedule } from "../apps/server/src/sound-schedule.ts";

const WORKDAYS = [1, 2, 3, 4, 5];
const fixed: SoundSchedule = { id: "recess", soundId: "bell", time: "12:00", until: null, weekdays: WORKDAYS };
const windowed: SoundSchedule = { id: "ten-ish", soundId: "voice", time: "10:00", until: "11:00", weekdays: WORKDAYS };

const minutesOfDay = (date: string) => Array.from({ length: 24 * 60 }, (_, minute) => saoPauloClock(new Date(Date.parse(`${date}T00:00:00-03:00`) + minute * 60_000)));
const ringsOn = (schedule: SoundSchedule, date: string) => minutesOfDay(date).filter((clock) => ringsAt(schedule, clock)).map((clock) => clock.time);
const days = Array.from({ length: 365 }, (_, index) => new Date(Date.UTC(2026, 0, 1 + index)).toISOString().slice(0, 10));

test("the clock reads São Paulo, not the server", () => {
  assert.deepEqual(saoPauloClock(new Date("2026-12-23T02:30:00Z")), { day: "2026-12-22", weekday: 2, time: "23:30" });
});

test("a schedule without a window rings only at its exact time", () => {
  assert.deepEqual(ringsOn(fixed, "2026-12-23"), ["12:00"]);
});

test("a window rings exactly once a day, inside it, and never on the weekend", () => {
  for (const date of ["2026-12-21", "2026-12-22", "2026-12-23", "2026-12-24", "2026-12-25"]) {
    const rings = ringsOn(windowed, date);
    assert.equal(rings.length, 1, date);
    assert.ok(rings[0]! >= "10:00" && rings[0]! < "11:00", `${date} ${rings[0]}`);
  }
  assert.deepEqual(ringsOn(windowed, "2026-12-26"), []);
  assert.deepEqual(ringsOn(windowed, "2026-12-27"), []);
});

test("the minute stays the same all day, so a restart neither repeats nor skips it", () => {
  assert.equal(ringTimeOn(windowed, "2026-12-23"), ringTimeOn({ ...windowed }, "2026-12-23"));
});

test("the minute changes from day to day and spreads over the whole hour", () => {
  const times = days.map((day) => ringTimeOn(windowed, day));
  assert.ok(new Set(times).size > 50);
  assert.ok(times.some((time) => time < "10:10"));
  assert.ok(times.some((time) => time >= "10:50"));
});

test("an end that is not after the start falls back to the exact time", () => {
  assert.equal(ringTimeOn({ ...windowed, until: "10:00" }, "2026-12-23"), "10:00");
  assert.equal(ringTimeOn({ ...windowed, until: "09:00" }, "2026-12-23"), "10:00");
});
