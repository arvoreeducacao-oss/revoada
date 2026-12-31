import { createHash } from "node:crypto";

const SAO_PAULO_CLOCK = new Intl.DateTimeFormat("en-US", { timeZone: "America/Sao_Paulo", weekday: "short", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

export interface SoundSchedule {
  id: string;
  soundId: string;
  time: string;
  until: string | null;
  weekdays: number[];
}

export interface Clock {
  day: string;
  weekday: number;
  time: string;
}

export const saoPauloClock = (date: Date): Clock => {
  const parts = Object.fromEntries(SAO_PAULO_CLOCK.formatToParts(date).map((part) => [part.type, part.value]));
  return { day: `${parts.year}-${parts.month}-${parts.day}`, weekday: WEEKDAYS.indexOf(parts.weekday ?? ""), time: `${parts.hour}:${parts.minute}` };
};

const minutesOf = (time: string) => {
  const [hours, minutes] = time.split(":").map(Number);
  return hours! * 60 + minutes!;
};

const timeOf = (minutes: number) => `${String(Math.floor(minutes / 60)).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}`;

export const ringTimeOn = (schedule: Pick<SoundSchedule, "id" | "time" | "until">, day: string) => {
  if (!schedule.until) return schedule.time;
  const start = minutesOf(schedule.time);
  const span = minutesOf(schedule.until) - start;
  if (!(span > 0)) return schedule.time;
  const draw = createHash("sha256").update(`${schedule.id}:${day}`).digest().readUInt32BE(0);
  return timeOf(start + (draw % span));
};

export const ringsAt = (schedule: SoundSchedule, clock: Clock) => schedule.weekdays.includes(clock.weekday) && ringTimeOn(schedule, clock.day) === clock.time;
