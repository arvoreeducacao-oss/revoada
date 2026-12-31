import { createReadStream, existsSync, mkdirSync, readdirSync, statSync, unlinkSync } from "node:fs";
import { writeFile } from "node:fs/promises";
import { join } from "node:path";
import { randomUUID } from "node:crypto";
import type { FastifyInstance, FastifyReply } from "fastify";
import sharp from "sharp";
import { AVATAR_MAX_BYTES, BANNER_HEIGHT, BANNER_MAX_BYTES, BANNER_WIDTH, sanitizeProfile, type UserProfile, type PresenceStatus, sanitizePresence, sanitizeStatusText, sanitizeStatusEmoji, sanitizeStatusFor, resolveStatusExpiry } from "@parrot/shared";
import { config } from "./config.js";
import { users } from "./db.js";
import { requireUser } from "./auth.js";
import { broadcast, setVisibility } from "./realtime.js";
import { chooseEntranceSound, publicEntranceSound, readSoundUpload, setEntranceSound } from "./sounds.js";

const IMAGE_EXT: Record<string, string> = { "image/png": "png", "image/jpeg": "jpg", "image/webp": "webp", "image/gif": "gif" };
const MIME_BY_EXT: Record<string, string> = { png: "image/png", jpg: "image/jpeg", webp: "image/webp", gif: "image/gif" };

const removeOwnedFiles = (dir: string, userId: string) => {
  for (const file of readdirSync(dir)) if (file.startsWith(`${userId}.`) || file.startsWith(`${userId}-`)) unlinkSync(join(dir, file));
};

const sendImageFile = (dir: string, file: string, reply: FastifyReply) => {
  if (!/^[\w-]+\.(png|jpg|webp|gif)$/.test(file)) return reply.code(404).send({ error: "não existe" });
  const path = join(dir, file);
  if (!existsSync(path)) return reply.code(404).send({ error: "não existe" });
  return reply.header("content-type", MIME_BY_EXT[file.split(".").pop()!]!).header("content-length", statSync(path).size).header("cache-control", "public, max-age=31536000, immutable").send(createReadStream(path));
};

export const registerProfileRoutes = (app: FastifyInstance) => {
  mkdirSync(config.avatarsDir, { recursive: true });
  mkdirSync(config.bannersDir, { recursive: true });

  app.patch("/me", async (req, reply) => {
    const user = requireUser(req, reply);
    if (!user) return;
    const body = (req.body ?? {}) as { name?: string; profile?: unknown; status?: unknown; statusText?: unknown; statusEmoji?: unknown; statusFor?: unknown };
    const touchesCustomStatus = body.statusText !== undefined || body.statusEmoji !== undefined || body.statusFor !== undefined;
    if (body.name === undefined && body.profile === undefined && body.status === undefined && !touchesCustomStatus) return reply.code(400).send({ error: "envie um nome, um perfil ou um status para atualizar" });
    const patch: { name?: string; profile?: UserProfile; status?: PresenceStatus; statusText?: string; statusEmoji?: string; statusExpiresAt?: string | null } = {};
    if (body.status !== undefined) patch.status = sanitizePresence(body.status);
    if (touchesCustomStatus) {
      const statusFor = body.statusFor === undefined ? undefined : sanitizeStatusFor(body.statusFor);
      if (statusFor === null) return reply.code(400).send({ error: "escolha por quanto tempo o status fica" });
      const statusText = body.statusText === undefined ? user.statusText : sanitizeStatusText(body.statusText);
      const statusEmoji = body.statusEmoji === undefined ? user.statusEmoji : sanitizeStatusEmoji(body.statusEmoji);
      const expiresAt = statusFor === undefined ? user.statusExpiresAt : resolveStatusExpiry(statusFor, new Date());
      Object.assign(patch, { statusText, statusEmoji, statusExpiresAt: statusText || statusEmoji ? expiresAt : null });
    }
    if (body.name !== undefined) {
      const clean = String(body.name).trim().replace(/\s+/g, " ").slice(0, 32);
      if (clean.length < 2) return reply.code(400).send({ error: "nome precisa de pelo menos 2 caracteres" });
      patch.name = clean;
    }
    if (body.profile !== undefined) patch.profile = sanitizeProfile(body.profile, user.profile);
    const updated = users.updateProfile(user.id, patch)!;
    broadcast({ type: "user", user: updated });
    if ((user.status === "invisible") !== (updated.status === "invisible")) setVisibility(user.id, updated.status !== "invisible");
    return updated;
  });

  app.post("/me/avatar", async (req, reply) => {
    const user = requireUser(req, reply);
    if (!user) return;
    const part = await req.file({ limits: { fileSize: AVATAR_MAX_BYTES } });
    const ext = part ? IMAGE_EXT[part.mimetype.toLowerCase()] : undefined;
    if (!part || !ext) return reply.code(400).send({ error: "envie uma imagem png, jpg, webp ou gif" });
    const buffer = await part.toBuffer();
    if (buffer.length > AVATAR_MAX_BYTES) return reply.code(413).send({ error: "imagem acima de 4 MB" });
    let normalized: Buffer;
    try {
      normalized = await sharp(buffer, { animated: ext === "gif" }).rotate().resize(512, 512, { fit: "cover", position: "attention" }).toFormat(ext === "gif" ? "gif" : "webp", { quality: 88 }).toBuffer();
    } catch {
      return reply.code(400).send({ error: "não consegui ler essa imagem" });
    }
    const finalExt = ext === "gif" ? "gif" : "webp";
    removeOwnedFiles(config.avatarsDir, user.id);
    const fileName = `${user.id}-${randomUUID().slice(0, 8)}.${finalExt}`;
    await writeFile(join(config.avatarsDir, fileName), normalized);
    const updated = users.updateProfile(user.id, { avatarUrl: `${config.publicUrl}/avatars/${fileName}` })!;
    broadcast({ type: "user", user: updated });
    return updated;
  });

  app.delete("/me/avatar", async (req, reply) => {
    const user = requireUser(req, reply);
    if (!user) return;
    removeOwnedFiles(config.avatarsDir, user.id);
    const updated = users.updateProfile(user.id, { avatarUrl: null })!;
    broadcast({ type: "user", user: updated });
    return updated;
  });

  app.post("/me/banner", async (req, reply) => {
    const user = requireUser(req, reply);
    if (!user) return;
    const part = await req.file({ limits: { fileSize: BANNER_MAX_BYTES } });
    const ext = part ? IMAGE_EXT[part.mimetype.toLowerCase()] : undefined;
    if (!part || !ext) return reply.code(400).send({ error: "envie uma imagem png, jpg, webp ou gif" });
    const buffer = await part.toBuffer();
    if (buffer.length > BANNER_MAX_BYTES) return reply.code(413).send({ error: "imagem acima de 8 MB" });
    let normalized: Buffer;
    try {
      normalized = await sharp(buffer, { animated: ext === "gif" }).rotate().resize(BANNER_WIDTH, BANNER_HEIGHT, { fit: "cover" }).toFormat(ext === "gif" ? "gif" : "webp", { quality: 86 }).toBuffer();
    } catch {
      return reply.code(400).send({ error: "não consegui ler essa imagem" });
    }
    const finalExt = ext === "gif" ? "gif" : "webp";
    removeOwnedFiles(config.bannersDir, user.id);
    const fileName = `${user.id}-${randomUUID().slice(0, 8)}.${finalExt}`;
    await writeFile(join(config.bannersDir, fileName), normalized);
    const updated = users.updateProfile(user.id, { profile: { ...user.profile, bannerUrl: `${config.publicUrl}/banners/${fileName}` } })!;
    broadcast({ type: "user", user: updated });
    return updated;
  });

  app.delete("/me/banner", async (req, reply) => {
    const user = requireUser(req, reply);
    if (!user) return;
    removeOwnedFiles(config.bannersDir, user.id);
    const updated = users.updateProfile(user.id, { profile: { ...user.profile, bannerUrl: null } })!;
    broadcast({ type: "user", user: updated });
    return updated;
  });

  app.get("/me/entrance-sound", async (req, reply) => {
    const user = requireUser(req, reply);
    if (!user) return;
    return { sound: publicEntranceSound(user.id) };
  });

  app.post("/me/entrance-sound", async (req, reply) => {
    const user = requireUser(req, reply);
    if (!user) return;
    const upload = await readSoundUpload(req, reply);
    if (!upload) return;
    return { sound: await setEntranceSound(user.id, upload) };
  });

  app.put("/me/entrance-sound", async (req, reply) => {
    const user = requireUser(req, reply);
    if (!user) return;
    const { soundId, volume } = (req.body ?? {}) as { soundId?: string; volume?: number };
    if (!soundId) return reply.code(400).send({ error: "soundId obrigatório" });
    const sound = chooseEntranceSound(user.id, soundId, Number(volume ?? 100));
    if (!sound) return reply.code(404).send({ error: "som não existe" });
    return { sound };
  });

  app.delete("/me/entrance-sound", async (req, reply) => {
    const user = requireUser(req, reply);
    if (!user) return;
    await setEntranceSound(user.id, null);
    return { sound: null };
  });

  app.get("/avatars/:file", async (req, reply) => sendImageFile(config.avatarsDir, (req.params as { file: string }).file, reply));

  app.get("/banners/:file", async (req, reply) => sendImageFile(config.bannersDir, (req.params as { file: string }).file, reply));
};
