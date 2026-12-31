import { createReadStream, existsSync, mkdirSync, statSync, unlinkSync } from "node:fs";
import { writeFile } from "node:fs/promises";
import { join } from "node:path";
import multipart from "@fastify/multipart";
import type { FastifyInstance } from "fastify";
import { ATTACHMENT_VIDEO_MAX_BYTES, AUDIO_EXT_BY_MIME, AVATAR_MAX_BYTES, BANNER_MAX_BYTES, ENTRANCE_SOUND_EMOJI, SOUND_MAX_BYTES } from "@parrot/shared";
import type { FastifyReply, FastifyRequest } from "fastify";
import { config } from "./config.js";
import { channels, sounds, users } from "./db.js";
import { requireUser } from "./auth.js";
import { broadcast } from "./realtime.js";

const UPLOAD_MAX_BYTES = Math.max(SOUND_MAX_BYTES, AVATAR_MAX_BYTES, BANNER_MAX_BYTES, ATTACHMENT_VIDEO_MAX_BYTES);

const cleanName = (value: unknown) => String(value ?? "").trim().slice(0, 40);
const cleanEmoji = (value: unknown) => {
  const text = String(value ?? "").trim();
  const first = [...text][0];
  return first && /\p{Extended_Pictographic}/u.test(first) ? [...text].slice(0, 2).join("").trim() : "🔊";
};
const cleanVolume = (value: unknown, fallback = 100) => {
  const n = Number(value);
  return Number.isFinite(n) ? Math.min(200, Math.max(0, Math.round(n))) : fallback;
};

const publicSound = <T extends { ext: string; personal: boolean }>(sound: T) => {
  const { ext: _ext, personal: _personal, ...rest } = sound;
  return rest;
};

const soundPath = (sound: { id: string; ext: string }) => join(config.soundsDir, `${sound.id}.${sound.ext}`);

const removeSoundFile = (sound: { id: string; ext: string }) => {
  const path = soundPath(sound);
  if (existsSync(path)) unlinkSync(path);
};

type SoundUpload = { fileBuffer: Buffer; mime: string; ext: string; fields: Record<string, string>; durationMs: number; volume: number };

export const readSoundUpload = async (req: FastifyRequest, reply: FastifyReply): Promise<SoundUpload | null> => {
  let fileBuffer: Buffer | null = null;
  let mime = "";
  const fields: Record<string, string> = {};
  for await (const part of req.parts()) {
    if (part.type === "file") {
      mime = part.mimetype.toLowerCase();
      fileBuffer = await part.toBuffer();
    } else {
      fields[part.fieldname] = String(part.value);
    }
  }
  const ext = AUDIO_EXT_BY_MIME[mime];
  if (!fileBuffer || !ext) {
    reply.code(400).send({ error: "envie um áudio mp3, ogg, wav, webm, m4a, aac ou flac" });
    return null;
  }
  if (fileBuffer.length > SOUND_MAX_BYTES) {
    reply.code(413).send({ error: "arquivo acima de 8 MB" });
    return null;
  }
  const durationMs = Math.max(0, Math.round(Number(fields.durationMs) || 0));
  return { fileBuffer, mime, ext, fields, durationMs, volume: cleanVolume(fields.volume) };
};

const storeSound = async (upload: SoundUpload, meta: { name: string; emoji: string; uploadedBy: string; personal: boolean }) => {
  const sound = sounds.create({ name: meta.name, emoji: meta.emoji, volume: upload.volume, durationMs: upload.durationMs, mime: upload.mime, ext: upload.ext, size: upload.fileBuffer.length, uploadedBy: meta.uploadedBy, personal: meta.personal });
  await writeFile(soundPath(sound), upload.fileBuffer);
  return sound;
};

const entranceSoundOf = (userId: string) => {
  const id = users.entranceSoundId(userId);
  const sound = id ? sounds.byId(id) : undefined;
  if (!sound || (sound.personal && sound.uploadedBy.id !== userId)) return undefined;
  const volume = users.entranceSoundVolume(userId);
  return volume === null ? sound : { ...sound, volume };
};

export const chooseEntranceSound = (userId: string, soundId: string, volume: number) => {
  const sound = sounds.byId(soundId);
  if (!sound || sound.personal) return null;
  const previous = entranceSoundOf(userId);
  if (previous?.personal) {
    sounds.remove(previous.id);
    removeSoundFile(previous);
  }
  users.setEntranceSound(userId, soundId, cleanVolume(volume));
  return publicEntranceSound(userId);
};

export const publicEntranceSound = (userId: string) => {
  const sound = entranceSoundOf(userId);
  return sound ? publicSound(sound) : null;
};

export const setEntranceSound = async (userId: string, upload: SoundUpload | null) => {
  const previous = entranceSoundOf(userId);
  if (previous?.personal) {
    sounds.remove(previous.id);
    removeSoundFile(previous);
  }
  if (!upload) {
    users.setEntranceSound(userId, null);
    return null;
  }
  const sound = await storeSound(upload, { name: "Som de entrada", emoji: ENTRANCE_SOUND_EMOJI, uploadedBy: userId, personal: true });
  users.setEntranceSound(userId, sound.id);
  return publicSound(sound);
};

export const registerSoundRoutes = async (app: FastifyInstance) => {
  mkdirSync(config.soundsDir, { recursive: true });
  await app.register(multipart, { limits: { fileSize: UPLOAD_MAX_BYTES, files: 1, fields: 8 } });

  app.get("/sounds", async (req, reply) => {
    if (!requireUser(req, reply)) return;
    return sounds.all().map(publicSound);
  });

  app.get("/sounds/:id/file", async (req, reply) => {
    const { id } = req.params as { id: string };
    const sound = sounds.byId(id);
    const path = sound ? soundPath(sound) : null;
    if (!sound || !path || !existsSync(path)) return reply.code(404).send({ error: "som não existe" });
    return reply
      .header("content-type", sound.mime)
      .header("content-length", statSync(path).size)
      .header("cache-control", "public, max-age=31536000, immutable")
      .send(createReadStream(path));
  });

  app.post("/sounds", async (req, reply) => {
    const user = requireUser(req, reply);
    if (!user) return;
    const upload = await readSoundUpload(req, reply);
    if (!upload) return;
    const name = cleanName(upload.fields.name);
    if (!name) return reply.code(400).send({ error: "nome obrigatório" });
    const sound = await storeSound(upload, { name, emoji: cleanEmoji(upload.fields.emoji), uploadedBy: user.id, personal: false });
    const result = publicSound(sound);
    broadcast({ type: "sound", sound: result });
    return result;
  });

  app.patch("/sounds/:id", async (req, reply) => {
    if (!requireUser(req, reply)) return;
    const { id } = req.params as { id: string };
    const body = (req.body ?? {}) as { name?: string; emoji?: string; volume?: number };
    const patch: { name?: string; emoji?: string; volume?: number } = {};
    if (body.name !== undefined) {
      const name = cleanName(body.name);
      if (!name) return reply.code(400).send({ error: "nome obrigatório" });
      patch.name = name;
    }
    if (body.emoji !== undefined) patch.emoji = cleanEmoji(body.emoji);
    if (body.volume !== undefined) patch.volume = cleanVolume(body.volume);
    if (sounds.byId(id)?.personal) return reply.code(404).send({ error: "som não existe" });
    const sound = sounds.update(id, patch);
    if (!sound) return reply.code(404).send({ error: "som não existe" });
    const result = publicSound(sound);
    broadcast({ type: "sound", sound: result });
    return result;
  });

  app.delete("/sounds/:id", async (req, reply) => {
    if (!requireUser(req, reply)) return;
    const { id } = req.params as { id: string };
    const sound = sounds.byId(id);
    if (!sound || sound.personal) return reply.code(404).send({ error: "som não existe" });
    sounds.remove(id);
    removeSoundFile(sound);
    broadcast({ type: "soundDeleted", soundId: id });
    return { ok: true };
  });

  app.post("/sounds/:id/play", async (req, reply) => {
    const user = requireUser(req, reply);
    if (!user) return;
    const { id } = req.params as { id: string };
    const { channelId, entrance } = (req.body ?? {}) as { channelId?: string; entrance?: boolean };
    const sound = sounds.byId(id);
    if (!sound) return reply.code(404).send({ error: "som não existe" });
    if (sound.personal && sound.uploadedBy.id !== user.id) return reply.code(403).send({ error: "esse som é de outra pessoa" });
    if (!channelId || channels.byId(channelId)?.kind !== "voice") return reply.code(400).send({ error: "só toca dentro de uma sala de voz" });
    const asEntrance = sound.personal || (entrance === true && users.entranceSoundId(user.id) === id);
    broadcast(asEntrance ? { type: "soundPlayed", soundId: id, userId: user.id, channelId, entrance: true, emoji: sound.emoji } : { type: "soundPlayed", soundId: id, userId: user.id, channelId });
    return { ok: true };
  });
};
