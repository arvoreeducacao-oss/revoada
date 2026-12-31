import Fastify, { type FastifyReply, type FastifyRequest } from "fastify";
import cors from "@fastify/cors";
import websocket from "@fastify/websocket";
import fastifyStatic from "@fastify/static";
import { existsSync } from "node:fs";
import { resolve } from "node:path";
import { registerSoundRoutes } from "./sounds.js";
import { registerWellnessRoutes } from "./wellness.js";
import { registerInstallerRoutes } from "./installers.js";
import { startScheduledSounds } from "./scheduled-sounds.js";
import { registerExtensions } from "./extensions.js";
import { registerProfileRoutes } from "./profile.js";
import { registerDictationRoutes } from "./dictation.js";
import { startAwayMoves } from "./away.js";
import { endBubble, enterBubble, registerBubbleRoutes } from "./bubbles.js";
import { startStatusSweeper } from "./status.js";
import { registerLegacyRedirect } from "./legacy-host.js";
import { registerAttachmentRoutes, removeChannelAttachmentFiles, removeMessageAttachmentFiles } from "./attachments.js";
import { config } from "./config.js";
import { registerAuthRoutes, requireUser, bearerToken } from "./auth.js";
import { ATTACHMENTS_PER_MESSAGE, MESSAGE_CONTENT_MAX, VOICE_USER_LIMIT_MAX, VOICE_USER_LIMIT_MIN, CHANNEL_MEDIA_KINDS, type ChannelMediaKind, channelLink, isBubble, isDoNotDisturb, parseVoiceUserLimit, voiceRoomFullMessage, type MessageCard, musicCommandOf, sanitizeCard, isSeekablePlayer, seekTargetOf } from "@parrot/shared";
import { attachments, channels, messages, sessions, users } from "./db.js";
import { mentionNotices, phoneSender } from "./phone-notices.js";
import { createRoomToken } from "./livekit.js";
import { hasMusic, obeyMusic } from "./music.js";
import { attach, broadcast, broadcastIn, isOnline, reserveVoiceSlot, sendPoke, sendToUser, voiceChannelOf, voiceRoomOccupancy } from "./realtime.js";

const redactToken = (url: string) => url.replace(/([?&](?:token|ticket)=)[^&]*/g, "$1[redacted]");

const app = Fastify({
  logger: {
    level: process.env.LOG_LEVEL ?? "info",
    serializers: {
      req: (req) => ({ method: req.method, url: redactToken(req.url), host: req.host, remoteAddress: req.ip, remotePort: req.socket?.remotePort }),
    },
  },
});
registerLegacyRedirect(app, config);
await app.register(cors, { origin: true, methods: ["GET", "HEAD", "POST", "PATCH", "DELETE"] });
await app.register(websocket);

registerAuthRoutes(app);
await registerSoundRoutes(app);
registerProfileRoutes(app);
await registerAttachmentRoutes(app);
registerWellnessRoutes(app);
await registerInstallerRoutes(app);
startScheduledSounds();
await registerExtensions(app);
registerBubbleRoutes(app);
registerDictationRoutes(app);
startAwayMoves(app.log);
startStatusSweeper(app.log);
const noticeMentions = mentionNotices({
  userById: users.byId,
  isOnline,
  isDoNotDisturb,
  linkTo: (channelId) => channelLink(config.publicUrl, channelId),
  send: phoneSender(config.phoneNotices, app.log),
});

app.get("/health", async () => ({ ok: true, livekit: config.livekit.url }));

app.get("/me", async (req, reply) => {
  const user = requireUser(req, reply);
  if (user) return user;
});

app.get("/channels", async (req, reply) => {
  if (!requireUser(req, reply)) return;
  return channels.all();
});

app.post("/channels", async (req, reply) => {
  if (!requireUser(req, reply)) return;
  const { name, kind, userLimit } = req.body as { name?: string; kind?: "text" | "voice"; userLimit?: unknown };
  const clean = name?.trim().toLowerCase().replace(/\s+/g, "-").slice(0, 40);
  if (!clean || (kind !== "text" && kind !== "voice")) return reply.code(400).send({ error: "name e kind (text|voice) obrigatórios" });
  const limit = parseVoiceUserLimit(kind === "voice" ? userLimit : undefined);
  if (!limit.ok) return reply.code(400).send({ error: `limite de pessoas precisa ser um número de ${VOICE_USER_LIMIT_MIN} a ${VOICE_USER_LIMIT_MAX}, ou vazio para sem limite` });
  const channel = channels.create(kind === "voice" ? name!.trim().slice(0, 40) : clean, kind, limit.limit);
  broadcast({ type: "channel", channel });
  return channel;
});

app.delete("/channels/:id", async (req, reply) => {
  const user = requireUser(req, reply);
  if (!user) return;
  if (!user.isAdmin) return reply.code(403).send({ error: "só admin exclui canal" });
  const { id } = req.params as { id: string };
  const channel = channels.byId(id);
  if (!channel) return reply.code(404).send({ error: "canal não existe" });
  if (channel.kind === "voice" && voiceRoomOccupancy(channel, "").occupied > 0) return reply.code(409).send({ error: `tem gente em ${channel.name}; espere a sala esvaziar pra excluir` });
  if (channel.kind === "text" && channels.all().filter((candidate) => candidate.kind === "text").length === 1) return reply.code(409).send({ error: "esse é o último canal de texto; crie outro antes de excluir" });
  req.log.info({ adminId: user.id, channelId: id }, "admin excluiu canal");
  if (isBubble(channel)) {
    endBubble(id);
    return { ok: true };
  }
  removeChannelAttachmentFiles(id);
  channels.remove(id);
  broadcast({ type: "channelDeleted", channelId: id });
  return { ok: true };
});

app.get("/channels/:id/messages", async (req, reply) => {
  if (!requireUser(req, reply)) return;
  const { id } = req.params as { id: string };
  const { before } = req.query as { before?: string };
  if (!channels.byId(id)) return reply.code(404).send({ error: "canal não existe" });
  return messages.list(id, before);
});

app.get("/channels/:id/media", async (req, reply) => {
  if (!requireUser(req, reply)) return;
  const { id } = req.params as { id: string };
  const { kind, before } = req.query as { kind?: string; before?: string };
  if (!channels.byId(id)) return reply.code(404).send({ error: "canal não existe" });
  const filter = (CHANNEL_MEDIA_KINDS as readonly string[]).includes(kind ?? "") ? (kind as ChannelMediaKind) : "all";
  return attachments.ofChannel(id, filter, before);
});

app.post("/channels/:id/messages", async (req, reply) => {
  const user = requireUser(req, reply);
  if (!user) return;
  const { id } = req.params as { id: string };
  const channel = channels.byId(id);
  if (!channel) return reply.code(404).send({ error: "canal não existe" });
  const { content, attachmentIds, card: rawCard, replyTo } = (req.body ?? {}) as { content?: string; attachmentIds?: unknown; card?: unknown; replyTo?: unknown };
  const clean = String(content ?? "").trim().slice(0, MESSAGE_CONTENT_MAX);
  const ids = Array.isArray(attachmentIds) ? attachmentIds.filter((value): value is string => typeof value === "string") : [];
  if (ids.length > ATTACHMENTS_PER_MESSAGE) return reply.code(400).send({ error: `no máximo ${ATTACHMENTS_PER_MESSAGE} imagens por mensagem` });
  if (rawCard !== undefined && rawCard !== null && !user.isBot) return reply.code(400).send({ error: "só bots mandam card" });
  const card = rawCard === undefined || rawCard === null ? null : sanitizeCard(rawCard);
  if (rawCard !== undefined && rawCard !== null && !card) return reply.code(400).send({ error: "card inválido" });
  if (!clean && ids.length === 0 && !card) return reply.code(400).send({ error: "mensagem vazia" });
  if (attachments.claimableCount(ids, user.id) !== ids.length) return reply.code(400).send({ error: "anexo inválido" });
  const command = card || user.isBot || !hasMusic() ? null : musicCommandOf(clean);
  const answered = typeof replyTo === "string" ? messages.byId(replyTo) : null;
  if (replyTo && (!answered || answered.channelId !== id)) return reply.code(400).send({ error: "a mensagem respondida não existe mais" });
  const message = messages.create(id, user, clean, ids, card, answered?.id ?? null);
  broadcastIn(id, { type: "message", message });
  if (!isBubble(channel)) noticeMentions(message);
  if (command) await obeyMusic(user, command);
  return message;
});

app.patch("/channels/:id/messages/:messageId", async (req, reply) => {
  const user = requireUser(req, reply);
  if (!user) return;
  const { id, messageId } = req.params as { id: string; messageId: string };
  const current = messages.byId(messageId);
  if (!current || current.channelId !== id) return reply.code(404).send({ error: "mensagem não existe" });
  if (current.author.id !== user.id) return reply.code(403).send({ error: "só quem escreveu edita" });
  const { content, card: rawCard } = (req.body ?? {}) as { content?: unknown; card?: unknown };
  const patch: { content?: string; card?: MessageCard | null } = {};
  if (content !== undefined) patch.content = String(content ?? "").trim().slice(0, MESSAGE_CONTENT_MAX);
  if (rawCard === null) patch.card = null;
  else if (rawCard !== undefined) {
    if (!user.isBot) return reply.code(400).send({ error: "só bots mandam card" });
    const card = sanitizeCard(rawCard);
    if (!card) return reply.code(400).send({ error: "card inválido" });
    patch.card = card;
  }
  if (patch.content === undefined && patch.card === undefined) return reply.code(400).send({ error: "envie content ou card" });
  const nextContent = patch.content ?? current.content;
  const nextCard = patch.card === undefined ? current.card : patch.card;
  if (!nextContent && !nextCard && current.attachments.length === 0) return reply.code(400).send({ error: "mensagem vazia" });
  const message = messages.update(messageId, patch)!;
  broadcastIn(id, { type: "messageUpdated", message });
  return message;
});

const EMOJI_PATTERN = /^\p{Extended_Pictographic}\p{Emoji_Modifier}?(\uFE0F|\u200D\p{Extended_Pictographic}\p{Emoji_Modifier}?)*$|^[\u{1F1E6}-\u{1F1FF}]{2}$/u;

app.delete("/channels/:id/messages/:messageId", async (req, reply) => {
  const user = requireUser(req, reply);
  if (!user) return;
  const { id, messageId } = req.params as { id: string; messageId: string };
  const existing = messages.byId(messageId);
  if (!existing || existing.channelId !== id) return reply.code(404).send({ error: "mensagem não existe" });
  if (existing.author.id !== user.id && !user.isAdmin) return reply.code(403).send({ error: "só quem escreveu pode apagar" });
  if (existing.author.id !== user.id) req.log.info({ adminId: user.id, messageId, authorId: existing.author.id }, "admin apagou mensagem");
  removeMessageAttachmentFiles(messageId);
  messages.remove(messageId);
  broadcastIn(id, { type: "messageDeleted", channelId: id, messageId });
  return { ok: true };
});

app.put("/channels/:id/messages/:messageId/reactions/:emoji", async (req, reply) => {
  const user = requireUser(req, reply);
  if (!user) return;
  const { id, messageId, emoji } = req.params as { id: string; messageId: string; emoji: string };
  const existing = messages.byId(messageId);
  if (!existing || existing.channelId !== id) return reply.code(404).send({ error: "mensagem não existe" });
  const clean = decodeURIComponent(emoji);
  if (!EMOJI_PATTERN.test(clean)) return reply.code(400).send({ error: "isso não é um emoji" });
  if (existing.reactions.length >= 20 && !existing.reactions.some((r) => r.emoji === clean)) return reply.code(400).send({ error: "essa mensagem já tem reações demais" });
  const message = messages.react(messageId, user.id, clean)!;
  broadcastIn(id, { type: "messageUpdated", message });
  return message;
});

app.delete("/channels/:id/messages/:messageId/reactions/:emoji", async (req, reply) => {
  const user = requireUser(req, reply);
  if (!user) return;
  const { id, messageId, emoji } = req.params as { id: string; messageId: string; emoji: string };
  const existing = messages.byId(messageId);
  if (!existing || existing.channelId !== id) return reply.code(404).send({ error: "mensagem não existe" });
  const message = messages.unreact(messageId, user.id, decodeURIComponent(emoji))!;
  broadcastIn(id, { type: "messageUpdated", message });
  return message;
});

app.post("/channels/:id/messages/:messageId/actions", async (req, reply) => {
  const user = requireUser(req, reply);
  if (!user) return;
  const { id, messageId } = req.params as { id: string; messageId: string };
  const { actionId } = (req.body ?? {}) as { actionId?: unknown };
  const message = messages.byId(messageId);
  if (!message || message.channelId !== id) return reply.code(404).send({ error: "mensagem não existe" });
  const card = message.card;
  const player = card?.kind === "player" ? card : null;
  const action = typeof actionId === "string" ? card?.actions.find((a) => a.id === actionId) : undefined;
  if (!action && !(typeof actionId === "string" && isSeekablePlayer(player) && seekTargetOf(actionId) !== null)) return reply.code(404).send({ error: "essa ação não existe mais" });
  if (action?.disabled) return reply.code(409).send({ error: "essa ação está desligada" });
  const delivered = sendToUser(message.author.id, { type: "cardAction", messageId, channelId: id, actionId: actionId as string, user });
  if (delivered === 0) return reply.code(409).send({ error: `${message.author.name} não está online` });
  return { ok: true };
});

app.get("/voice/:id/token", async (req, reply) => {
  const user = requireUser(req, reply);
  if (!user) return;
  const { id } = req.params as { id: string };
  const channel = channels.byId(id);
  if (!channel || channel.kind !== "voice") return reply.code(404).send({ error: "sala de voz não existe" });
  const { occupied, full } = voiceRoomOccupancy(channel, user.id);
  if (full) return reply.code(409).send({ error: voiceRoomFullMessage(channel, occupied) });
  if (!enterBubble(channel, user.id)) return reply.code(423).send({ error: `${channel.name} está trancada. Peça para entrar.` });
  reserveVoiceSlot(user.id, channel.id);
  return { url: config.livekit.url, token: await createRoomToken(user, channel.id) };
});

app.post("/voice/:id/poke", async (req, reply) => {
  const user = requireUser(req, reply);
  if (!user) return;
  const { id } = req.params as { id: string };
  const { userId } = (req.body ?? {}) as { userId?: unknown };
  const channel = channels.byId(id);
  if (!channel || channel.kind !== "voice") return reply.code(404).send({ error: "sala de voz não existe" });
  const target = typeof userId === "string" ? users.byId(userId) : undefined;
  if (!target) return reply.code(404).send({ error: "essa pessoa não existe" });
  if (target.id === user.id) return reply.code(409).send({ error: "cutucar a si mesmo não chama a sua atenção" });
  if (!voiceChannelOf(user.id)) return reply.code(409).send({ error: "Entre numa sala de voz pra cutucar alguém." });
  if (voiceChannelOf(target.id) !== channel.id) return reply.code(409).send({ error: `${target.name} não está em ${channel.name}.` });
  const result = sendPoke(user.id, target.id, channel.id);
  if (!result.ok) {
    const minutes = Math.ceil((result.blockedUntil - Date.now()) / 60_000);
    const error = result.triggered ? `Você cutucou ${target.name} mais de 3 vezes em 3 minutos — sem cutucar ninguém por 30 min.` : `Você está sem cutucar ninguém — faltam ${minutes} min.`;
    return reply.code(429).send({ error });
  }
  if (result.delivered === 0) return reply.code(409).send({ error: `${target.name} não está online` });
  return { ok: true };
});

app.get("/ws", { websocket: true }, (socket, req) => {
  const token = bearerToken(req);
  const user = token ? sessions.resolve(token) : undefined;
  if (!user) {
    socket.close(4001, "não autenticado");
    return;
  }
  attach(socket, user, req.log);
});

const webDir = config.webDir ?? resolve(import.meta.dirname, "../../desktop/out/web");
if (existsSync(resolve(webDir, "index.html"))) {
  await app.register(fastifyStatic, {
    root: webDir,
    prefix: "/",
    wildcard: true,
    index: false,
    preCompressed: true,
    cacheControl: false,
    setHeaders: (reply, path) => {
      if (/\/assets\/|\/deepfilternet3\//.test(path)) reply.header("cache-control", "public, max-age=31536000, immutable");
      else reply.header("cache-control", "no-cache");
    },
  });
  app.get("/", async (_req, reply) => reply.header("cache-control", "no-cache").sendFile("index.html"));
  app.log.info(`app web servido de ${webDir}`);
} else {
  app.log.warn(`app web não encontrado em ${webDir}; só a API está no ar`);
}

await app.listen({ port: config.port, host: "0.0.0.0" });
