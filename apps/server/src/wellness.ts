import type { FastifyInstance, FastifyReply } from "fastify";
import { WELLNESS_KINDS, WELLNESS_MINUTES, anyWellnessSound, defaultWellnessMinutes, isWellnessKind, isWellnessMinutes, type WellnessKind, type WellnessRoom } from "@parrot/shared";
import { requireUser } from "./auth.js";
import { config } from "./config.js";
import { channels, wellnessSettings } from "./db.js";
import { broadcast, onUserOnline, onVoiceChange, sendToUser, voiceChannelOf, voiceUsersIn } from "./realtime.js";
import { registerWellnessSoundRoutes, wellnessSounds } from "./wellness-sounds.js";

const timers = new Map<string, { timer: ReturnType<typeof setTimeout>; nextAt: number }>();
const timerKey = (channelId: string, kind: WellnessKind) => `${channelId}:${kind}`;

const storedSettings = (channelId: string) => {
  const rows = wellnessSettings.ofChannel(channelId);
  return Object.fromEntries(
    WELLNESS_KINDS.map((kind) => {
      const row = rows.find((candidate) => candidate.kind === kind);
      const minutes = isWellnessMinutes(kind, row?.minutes) ? row.minutes : defaultWellnessMinutes(kind);
      return [kind, { enabled: row?.enabled === true, minutes, updatedBy: row?.updatedBy ?? null }];
    }),
  ) as Record<WellnessKind, { enabled: boolean; minutes: number; updatedBy: string | null }>;
};

const roomSettings = (channelId: string): WellnessRoom => {
  const stored = storedSettings(channelId);
  const now = Date.now();
  return Object.fromEntries(
    WELLNESS_KINDS.map((kind) => {
      const running = timers.get(timerKey(channelId, kind));
      return [kind, { ...stored[kind], options: [...WELLNESS_MINUTES[kind]], nextInMs: running ? Math.max(0, running.nextAt - now) : null }];
    }),
  ) as WellnessRoom;
};

const announce = (channelId: string, change?: { kind: WellnessKind; byUserId: string }) => broadcast({ type: "wellness", channelId, settings: roomSettings(channelId), change });

const stop = (channelId: string, kind: WellnessKind) => {
  const key = timerKey(channelId, kind);
  const running = timers.get(key);
  if (!running) return false;
  clearTimeout(running.timer);
  timers.delete(key);
  return true;
};

const start = (channelId: string, kind: WellnessKind, minutes: number) => {
  stop(channelId, kind);
  const delay = minutes * config.wellnessMinuteMs;
  timers.set(timerKey(channelId, kind), { timer: setTimeout(() => ring(channelId, kind), delay), nextAt: Date.now() + delay });
};

const ring = (channelId: string, kind: WellnessKind) => {
  timers.delete(timerKey(channelId, kind));
  if (!channels.byId(channelId)) return;
  const setting = storedSettings(channelId)[kind];
  if (!setting.enabled || voiceUsersIn(channelId).length === 0) {
    announce(channelId);
    return;
  }
  broadcast({ type: "wellnessReminder", kind, channelId, byUserId: setting.updatedBy ?? "", sound: anyWellnessSound(wellnessSounds, kind) });
  start(channelId, kind, setting.minutes);
  announce(channelId);
};

const reconcile = (channelId: string) => {
  const occupied = voiceUsersIn(channelId).length > 0;
  const stored = storedSettings(channelId);
  let changed = false;
  for (const kind of WELLNESS_KINDS) {
    const running = timers.has(timerKey(channelId, kind));
    const shouldRun = occupied && stored[kind].enabled;
    if (shouldRun && !running) {
      start(channelId, kind, stored[kind].minutes);
      changed = true;
    }
    if (!shouldRun && running) changed = stop(channelId, kind) || changed;
  }
  if (changed) announce(channelId);
};

const voiceChannelIds = () => channels.all().filter((channel) => channel.kind === "voice").map((channel) => channel.id);

export const registerWellnessRoutes = (app: FastifyInstance) => {
  registerWellnessSoundRoutes(app);
  onVoiceChange(() => {
    for (const channelId of voiceChannelIds()) reconcile(channelId);
  });
  onUserOnline((userId) => {
    for (const channelId of voiceChannelIds()) sendToUser(userId, { type: "wellness", channelId, settings: roomSettings(channelId) });
  });

  app.put("/voice/:id/wellness/:kind", async (req, reply) => {
    const user = requireUser(req, reply);
    if (!user) return;
    const { id, kind } = req.params as { id: string; kind: string };
    if (!isWellnessKind(kind)) return reply.code(404).send({ error: "lembrete não existe" });
    const channel = channels.byId(id);
    if (!channel || channel.kind !== "voice") return reply.code(404).send({ error: "sala de voz não existe" });
    if (voiceChannelOf(user.id) !== channel.id) return reply.code(409).send({ error: `entre em ${channel.name} pra mudar os lembretes dela` });
    const { enabled, minutes } = (req.body ?? {}) as { enabled?: unknown; minutes?: unknown };
    if (enabled !== undefined && typeof enabled !== "boolean") return reply.code(400).send({ error: "enabled precisa ser true ou false" });
    if (minutes !== undefined && !isWellnessMinutes(kind, minutes)) return reply.code(400).send({ error: "esse intervalo não existe pra esse lembrete" });
    const current = storedSettings(channel.id)[kind];
    const next = { enabled: enabled ?? current.enabled, minutes: minutes ?? current.minutes };
    wellnessSettings.save({ channelId: channel.id, kind, ...next, updatedBy: user.id });
    if (next.enabled) start(channel.id, kind, next.minutes);
    else stop(channel.id, kind);
    announce(channel.id, { kind, byUserId: user.id });
    return roomSettings(channel.id);
  });

  const retired = async (_req: unknown, reply: FastifyReply) =>
    reply.code(410).send({ error: "os lembretes de bem-estar agora são da sala. Atualize a Revoada pra ver e mudar a config compartilhada." });
  app.post("/voice/:id/water", retired);
  app.post("/voice/:id/wellness/:kind", retired);
};
