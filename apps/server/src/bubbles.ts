import type { FastifyInstance, FastifyReply } from "fastify";
import { BUBBLE_EMPTY_MS, BUBBLE_KNOCK_COOLDOWN_MS, bubbleName, canEnterBubble, canOpenBubble, cleanGuests, homeRoomOf, isBubble, type BubbleInfo, type BubbleInvite, type Channel, type User } from "@parrot/shared";
import { removeChannelAttachmentFiles } from "./attachments.js";
import { requireUser } from "./auth.js";
import { config } from "./config.js";
import { channels, users } from "./db.js";
import { broadcast, onUserOnline, onVoiceChange, sendToUser, voiceChannelOf, voiceInsiders, voiceUsersIn } from "./realtime.js";

const invites = new Map<string, BubbleInvite>();
const emptyTimers = new Map<string, ReturnType<typeof setTimeout>>();
const lastKnock = new Map<string, number>();

const inviteKey = (bubbleId: string, userId: string) => `${bubbleId}:${userId}`;
const invitesOf = (userId: string) => [...invites.values()].filter((invite) => invite.userId === userId);
const invitedTo = (bubbleId: string) => new Set([...invites.values()].filter((invite) => invite.bubbleId === bubbleId).map((invite) => invite.userId));
const sendInvites = (userId: string) => sendToUser(userId, { type: "bubbleInvites", invites: invitesOf(userId) });

const bubbleById = (id: string) => {
  const channel = channels.byId(id);
  return channel && isBubble(channel) ? channel : null;
};

const dropInvite = (bubbleId: string, userId: string) => {
  if (!invites.delete(inviteKey(bubbleId, userId))) return false;
  sendInvites(userId);
  return true;
};

const invite = (bubbleId: string, byUserId: string, userIds: string[]) => {
  const inside = voiceInsiders(bubbleId);
  for (const userId of userIds) {
    if (inside.has(userId)) continue;
    invites.set(inviteKey(bubbleId, userId), { bubbleId, userId, byUserId, createdAt: Date.now() });
    sendInvites(userId);
  }
};

const announceBubble = (id: string) => {
  const channel = channels.byId(id);
  if (channel) broadcast({ type: "channel", channel });
};

const stopEmptyTimer = (id: string) => {
  clearTimeout(emptyTimers.get(id));
  emptyTimers.delete(id);
};

export const endBubble = (id: string) => {
  stopEmptyTimer(id);
  if (!bubbleById(id)) return;
  for (const userId of invitedTo(id)) dropInvite(id, userId);
  for (const key of lastKnock.keys()) if (key.startsWith(`${id}:`)) lastKnock.delete(key);
  removeChannelAttachmentFiles(id);
  channels.remove(id);
  broadcast({ type: "channelDeleted", channelId: id });
};

const endWhenEmpty = (id: string) => {
  if (emptyTimers.has(id)) return;
  const timer = setTimeout(() => {
    emptyTimers.delete(id);
    if (voiceInsiders(id).size > 0) return endWhenEmpty(id);
    endBubble(id);
  }, BUBBLE_EMPTY_MS);
  timer.unref();
  emptyTimers.set(id, timer);
};

const watchBubbles = () => {
  for (const channel of channels.all()) {
    if (!isBubble(channel)) continue;
    if (voiceUsersIn(channel.id).length > 0) stopEmptyTimer(channel.id);
    else endWhenEmpty(channel.id);
  }
};

const admit = (id: string, userId: string) => {
  const admitted = channels.bubbleAdmitted(id);
  if (admitted && !admitted.has(userId)) channels.updateBubble(id, { admitted: [...admitted, userId] });
};

export const enterBubble = (channel: Channel, userId: string) => {
  if (!isBubble(channel)) return true;
  const admitted = channels.bubbleAdmitted(channel.id) ?? new Set<string>();
  if (!canEnterBubble(channel.bubble, userId, { inside: voiceInsiders(channel.id), admitted, invited: invitedTo(channel.id) })) return false;
  admit(channel.id, userId);
  dropInvite(channel.id, userId);
  return true;
};

const hostOf = (user: User) => {
  const current = channels.byId(voiceChannelOf(user.id) ?? "");
  if (current && isBubble(current)) return current.bubble.hostChannelId;
  return (current ?? homeRoomOf(channels.all(), config.awayRoom))?.id ?? null;
};

const requireInsider = (id: string, user: User, reply: FastifyReply) => {
  const channel = bubbleById(id);
  if (!channel) {
    reply.code(404).send({ error: "essa bolha já acabou" });
    return null;
  }
  if (!voiceInsiders(id).has(user.id)) {
    reply.code(403).send({ error: "só quem está na bolha pode fazer isso" });
    return null;
  }
  return channel;
};

export const registerBubbleRoutes = (app: FastifyInstance) => {
  watchBubbles();
  onVoiceChange(watchBubbles);
  onUserOnline(sendInvites);

  app.addHook("preHandler", async (req, reply) => {
    if (!req.routeOptions.url?.startsWith("/channels/:id/")) return;
    const { id } = req.params as { id: string };
    if (!bubbleById(id)) return;
    const user = requireUser(req, reply);
    if (!user) return reply;
    if (!voiceInsiders(id).has(user.id)) return reply.code(403).send({ error: "essa conversa é de quem está na bolha" });
  });

  app.post("/bubbles", async (req, reply) => {
    const user = requireUser(req, reply);
    if (!user) return;
    const body = (req.body ?? {}) as { userIds?: unknown; locked?: unknown };
    const hostChannelId = hostOf(user);
    if (!hostChannelId) return reply.code(409).send({ error: "não há sala para abrir a bolha" });
    if (!canOpenBubble(channels.all(), user.id)) return reply.code(429).send({ error: "você já tem bolhas demais abertas; espere uma acabar" });
    const info: BubbleInfo = { hostChannelId, createdBy: user.id, locked: body.locked === true };
    const channel = channels.createBubble(bubbleName(user.name), info);
    broadcast({ type: "channel", channel });
    endWhenEmpty(channel.id);
    invite(channel.id, user.id, cleanGuests(body.userIds, user.id, (userId) => users.byId(userId)?.isBot === false));
    return channel;
  });

  app.post("/bubbles/:id/invites", async (req, reply) => {
    const user = requireUser(req, reply);
    if (!user) return;
    const { id } = req.params as { id: string };
    if (!requireInsider(id, user, reply)) return reply;
    const guests = cleanGuests((req.body as { userIds?: unknown } | null)?.userIds, user.id, (userId) => users.byId(userId)?.isBot === false);
    if (guests.length === 0) return reply.code(400).send({ error: "escolha quem chamar" });
    invite(id, user.id, guests);
    return { ok: true };
  });

  app.post("/bubbles/:id/decline", async (req, reply) => {
    const user = requireUser(req, reply);
    if (!user) return;
    const { id } = req.params as { id: string };
    const invited = invites.get(inviteKey(id, user.id));
    if (!invited) return { ok: true };
    dropInvite(id, user.id);
    sendToUser(invited.byUserId, { type: "bubbleDeclined", bubbleId: id, userId: user.id });
    return { ok: true };
  });

  app.patch("/bubbles/:id", async (req, reply) => {
    const user = requireUser(req, reply);
    if (!user) return;
    const { id } = req.params as { id: string };
    if (!requireInsider(id, user, reply)) return reply;
    const { locked } = (req.body ?? {}) as { locked?: unknown };
    if (typeof locked !== "boolean") return reply.code(400).send({ error: "envie locked" });
    channels.updateBubble(id, { locked, ...(locked ? { admitted: voiceInsiders(id) } : {}) });
    announceBubble(id);
    return channels.byId(id);
  });

  app.post("/bubbles/:id/knock", async (req, reply) => {
    const user = requireUser(req, reply);
    if (!user) return;
    const { id } = req.params as { id: string };
    const channel = bubbleById(id);
    if (!channel) return reply.code(404).send({ error: "essa bolha já acabou" });
    if (enterBubble(channel, user.id)) return { open: true };
    const key = inviteKey(id, user.id);
    if (Date.now() - (lastKnock.get(key) ?? 0) < BUBBLE_KNOCK_COOLDOWN_MS) return reply.code(429).send({ error: "você já pediu; espere a resposta" });
    lastKnock.set(key, Date.now());
    for (const userId of voiceInsiders(id)) sendToUser(userId, { type: "bubbleKnock", bubbleId: id, userId: user.id });
    return { open: false };
  });

  app.post("/bubbles/:id/admit", async (req, reply) => {
    const user = requireUser(req, reply);
    if (!user) return;
    const { id } = req.params as { id: string };
    if (!requireInsider(id, user, reply)) return reply;
    const { userId } = (req.body ?? {}) as { userId?: unknown };
    if (typeof userId !== "string" || !lastKnock.has(inviteKey(id, userId))) return reply.code(404).send({ error: "essa pessoa não pediu para entrar" });
    lastKnock.delete(inviteKey(id, userId));
    admit(id, userId);
    sendToUser(userId, { type: "bubbleAdmitted", bubbleId: id, byUserId: user.id });
    return { ok: true };
  });
};
