import { isDoNotDisturb } from "@parrot/shared";
import { scheduledSounds, sounds, users } from "./db.js";
import { sendToUser, voiceUserIds } from "./realtime.js";
import { ringsAt, saoPauloClock } from "./sound-schedule.js";

const TICK_MS = 15_000;

let lastMinute = "";

const tick = () => {
  const clock = saoPauloClock(new Date());
  const minute = `${clock.day} ${clock.time}`;
  if (minute === lastMinute) return;
  lastMinute = minute;
  for (const schedule of scheduledSounds.all()) {
    if (!ringsAt(schedule, clock) || !sounds.byId(schedule.soundId)) continue;
    for (const userId of voiceUserIds()) {
      if (isDoNotDisturb(users.byId(userId))) continue;
      sendToUser(userId, { type: "scheduledSound", soundId: schedule.soundId });
    }
  }
};

export const startScheduledSounds = () => setInterval(tick, TICK_MS);
