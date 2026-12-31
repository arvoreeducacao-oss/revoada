import { newsChannel } from "./news-channel.js";
import { newsTopics } from "./news-current.js";
import { wellnessSounds } from "./wellness-sounds.js";
import type { WebSocket } from "ws";
import type { FastifyBaseLogger } from "fastify";
import { VOICE_DIAG_BATCH_MAX, VOICE_DIAG_DETAIL_MAX, handRaisedAtAfter, voiceOccupants, type Channel, type ClientEvent, type ServerEvent, type StageEvent, type User, type VoiceMoveReason, type VoiceParticipant, type VoiceStage } from "@parrot/shared";
import { channels, messages, users } from "./db.js";
import { config } from "./config.js";

interface Connection {
  socket: WebSocket;
  user: User;
  alive: boolean;
}

const latestMessages = () => channels.all().filter((channel) => channel.kind === "text").flatMap((channel) => messages.list(channel.id, undefined, 1));

const connections = new Set<Connection>();
const voiceByUser = new Map<string, { owner: Connection; participant: VoiceParticipant }>();
const stages = new Map<string, VoiceStage>();

const VOICE_RESERVATION_MS = 20_000;
const voiceReservations = new Map<string, { channelId: string; expiresAt: number }>();

setInterval(() => {
  for (const c of connections) {
    if (!c.alive) {
      c.socket.terminate();
      continue;
    }
    c.alive = false;
    c.socket.ping();
  }
}, config.wsHeartbeatMs).unref();

const send = (socket: WebSocket, event: ServerEvent) => {
  if (socket.readyState === socket.OPEN) socket.send(JSON.stringify(event));
};

export const broadcast = (event: ServerEvent) => {
  const payload = JSON.stringify(event);
  for (const c of connections) if (c.socket.readyState === c.socket.OPEN) c.socket.send(payload);
};

const insidersOf = (channelId: string) => {
  const inside = voiceOccupants(voiceParticipants(), channelId);
  const now = Date.now();
  for (const [userId, reservation] of voiceReservations) if (reservation.channelId === channelId && reservation.expiresAt >= now) inside.add(userId);
  return inside;
};

export const voiceInsiders = (channelId: string): ReadonlySet<string> => insidersOf(channelId);

export const broadcastIn = (channelId: string, event: ServerEvent) => {
  if (!channels.bubbleAdmitted(channelId)) return broadcast(event);
  const inside = insidersOf(channelId);
  for (const c of connections) if (inside.has(c.user.id)) send(c.socket, event);
};

const maySitIn = (channelId: string, userId: string) => Boolean(channels.byId(channelId)) && (channels.bubbleAdmitted(channelId)?.has(userId) ?? true);

const visible = (userId: string) => users.byId(userId)?.status !== "invisible";
const onlineIds = () => [...new Set([...connections].map((c) => c.user.id))].filter(visible);
export const voiceParticipants = () => [...voiceByUser.values()].map((v) => v.participant);
const stageEvents = (): StageEvent[] => [...stages].map(([channelId, stage]) => ({ channelId, stage }));

export const stageOf = (channelId: string) => stages.get(channelId) ?? null;

export const setStage = (channelId: string, stage: VoiceStage | null) => {
  if (stage) stages.set(channelId, stage);
  else if (!stages.delete(channelId)) return;
  broadcast({ type: "stage", channelId, stage });
};

export const isOnline = (userId: string) => [...connections].some((c) => c.user.id === userId);

const occupantsOf = (channelId: string, exceptUserId: string) => {
  const occupants = voiceOccupants(voiceParticipants(), channelId);
  const now = Date.now();
  for (const [userId, reservation] of voiceReservations) {
    if (reservation.expiresAt < now) voiceReservations.delete(userId);
    else if (reservation.channelId === channelId) occupants.add(userId);
  }
  occupants.delete(exceptUserId);
  return occupants.size;
};

export const voiceRoomOccupancy = (channel: Channel, userId: string) => {
  const occupied = occupantsOf(channel.id, userId);
  return { occupied, full: channel.userLimit !== null && occupied >= channel.userLimit };
};

export const reserveVoiceSlot = (userId: string, channelId: string) => {
  voiceReservations.set(userId, { channelId, expiresAt: Date.now() + VOICE_RESERVATION_MS });
};

export const sendToUser = (userId: string, event: ServerEvent) => {
  let delivered = 0;
  for (const c of connections) {
    if (c.user.id !== userId || c.socket.readyState !== c.socket.OPEN) continue;
    c.socket.send(JSON.stringify(event));
    delivered++;
  }
  return delivered;
};

export const setVisibility = (userId: string, visibleNow: boolean) => {
  if (isOnline(userId)) broadcast({ type: "presence", userId, online: visibleNow });
};

export const voiceChannelOf = (userId: string) => voiceByUser.get(userId)?.participant.channelId ?? null;

export const voiceUserIds = () => [...new Set(voiceParticipants().map((p) => p.userId))];

export const voiceUsersIn = (channelId: string) => [...voiceOccupants(voiceParticipants(), channelId)];

const voiceListeners = new Set<() => void>();

export const onVoiceChange = (listener: () => void) => {
  voiceListeners.add(listener);
  return () => {
    voiceListeners.delete(listener);
  };
};

const announceVoice = () => {
  broadcast({ type: "voice", participants: voiceParticipants() });
  for (const listener of voiceListeners) listener();
};

const onlineListeners = new Set<(userId: string) => void>();

export const onUserOnline = (listener: (userId: string) => void) => {
  onlineListeners.add(listener);
  return () => {
    onlineListeners.delete(listener);
  };
};

export const moveVoiceUser = (userId: string, channelId: string, byUserId: string, reason?: VoiceMoveReason) => {
  const voice = voiceByUser.get(userId);
  if (!voice || voice.participant.channelId === channelId) return 0;
  broadcast({ type: "voiceMoved", userId, channelId, fromChannelId: voice.participant.channelId, byUserId, ...(reason ? { reason } : {}) });
  return 1;
};

const POKE_WINDOW_MS = 3 * 60_000;
const POKE_MAX_SAME_TARGET = 3;
const POKE_BLOCK_MS = 30 * 60_000;
const pokeTimes = new Map<string, number[]>();
const pokeBlockedUntil = new Map<string, number>();

export type PokeResult = { ok: true; delivered: number } | { ok: false; blockedUntil: number; triggered: boolean };

export const sendPoke = (byUserId: string, targetId: string, channelId: string): PokeResult => {
  const now = Date.now();
  const blockedUntil = pokeBlockedUntil.get(byUserId);
  if (blockedUntil !== undefined) {
    if (blockedUntil > now) return { ok: false, blockedUntil, triggered: false };
    pokeBlockedUntil.delete(byUserId);
  }
  const key = `${byUserId}:${targetId}`;
  const recent = (pokeTimes.get(key) ?? []).filter((at) => now - at < POKE_WINDOW_MS);
  if (recent.length >= POKE_MAX_SAME_TARGET) {
    pokeBlockedUntil.set(byUserId, now + POKE_BLOCK_MS);
    pokeTimes.set(key, recent);
    return { ok: false, blockedUntil: now + POKE_BLOCK_MS, triggered: true };
  }
  recent.push(now);
  pokeTimes.set(key, recent);
  return { ok: true, delivered: sendToUser(targetId, { type: "poke", channelId, byUserId }) };
};

const VOICE_DIAG_WINDOW_MS = 60_000;
const VOICE_DIAG_MAX_PER_WINDOW = 60;

const voiceDiagLimiter = () => {
  let windowStart = 0;
  let count = 0;
  return (amount: number) => {
    const now = Date.now();
    if (now - windowStart > VOICE_DIAG_WINDOW_MS) {
      windowStart = now;
      count = 0;
    }
    const allowed = Math.max(0, Math.min(amount, VOICE_DIAG_MAX_PER_WINDOW - count));
    count += allowed;
    return allowed;
  };
};

export const attach = (socket: WebSocket, user: User, log: FastifyBaseLogger) => {
  const connection: Connection = { socket, user, alive: true };
  const allowVoiceDiag = voiceDiagLimiter();
  const wasOnline = isOnline(user.id);
  if (!wasOnline) broadcast({ type: "user", user });
  connections.add(connection);

  send(socket, { type: "ready", me: user, users: users.all(), channels: channels.all(), online: onlineIds(), voice: voiceParticipants(), stages: stageEvents(), newsChannelId: newsChannel()?.id ?? null, latest: latestMessages(), extensions: config.extensions, newsTopics: newsTopics(), wellnessSounds, awayRoom: config.awayRoom });
  if (!wasOnline && visible(user.id)) broadcast({ type: "presence", userId: user.id, online: true });
  for (const listener of onlineListeners) listener(user.id);

  socket.on("pong", () => {
    connection.alive = true;
  });

  const releaseVoice = () => {
    if (voiceByUser.get(user.id)?.owner !== connection) return false;
    voiceByUser.delete(user.id);
    return true;
  };

  socket.on("message", (raw) => {
    let event: ClientEvent;
    try {
      event = JSON.parse(raw.toString());
    } catch {
      return;
    }
    if (event.type === "typing") {
      broadcastIn(event.channelId, { type: "typing", channelId: event.channelId, userId: user.id });
    } else if (event.type === "voiceDiag") {
      const entries = Array.isArray(event.entries) ? event.entries.slice(0, VOICE_DIAG_BATCH_MAX) : [];
      for (const entry of entries.slice(0, allowVoiceDiag(entries.length))) {
        log.info({ voiceDiag: { userId: user.id, userName: user.name, at: new Date(Number(entry.at) || Date.now()).toISOString(), event: String(entry.event).slice(0, 60), channelId: entry.channelId ?? null, detail: entry.detail ? String(entry.detail).slice(0, VOICE_DIAG_DETAIL_MAX) : undefined } }, "voice diag");
      }
    } else if (event.type === "voiceState") {
      if (event.channelId) {
        if (!maySitIn(event.channelId, user.id)) return;
        const previous = voiceByUser.get(user.id);
        const handRaisedAt = handRaisedAtAfter(previous?.participant, event.channelId, event.handRaised === true, Date.now());
        const participant = { userId: user.id, channelId: event.channelId, muted: event.muted, deafened: event.deafened === true, camera: event.camera, screen: event.screen, handRaisedAt };
        const unchanged = previous?.owner === connection && !voiceReservations.has(user.id) && previous.participant.channelId === participant.channelId && previous.participant.muted === participant.muted && previous.participant.deafened === participant.deafened && previous.participant.camera === participant.camera && previous.participant.screen === participant.screen && previous.participant.handRaisedAt === participant.handRaisedAt;
        if (unchanged) return;
        voiceByUser.set(user.id, { owner: connection, participant });
        if (voiceReservations.get(user.id)?.channelId === event.channelId) voiceReservations.delete(user.id);
      } else if (!releaseVoice()) return;
      announceVoice();
    }
  });

  socket.on("close", () => {
    connections.delete(connection);
    if (releaseVoice()) announceVoice();
    if (!isOnline(user.id) && visible(user.id)) broadcast({ type: "presence", userId: user.id, online: false });
  });
};
