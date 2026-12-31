import { createReadStream, createWriteStream, existsSync, mkdirSync, unlinkSync } from "node:fs";
import { pipeline } from "node:stream/promises";
import { join } from "node:path";
import { randomUUID } from "node:crypto";
import type { FastifyInstance } from "fastify";
import fastifyStatic from "@fastify/static";
import sharp from "sharp";
import { ATTACHMENT_EXT_BY_MIME, ATTACHMENT_MAX_BYTES, ATTACHMENT_VIDEO_MAX_BYTES, attachmentMaxBytes, isAttachmentBlocked, isAttachmentImageMime, isAttachmentVideoMime } from "@parrot/shared";
import { config } from "./config.js";
import { attachments } from "./db.js";
import { requireUser } from "./auth.js";

const ORPHAN_SWEEP_MS = 60 * 60 * 1000;
const megabytes = (bytes: number) => Math.round(bytes / (1024 * 1024));

const cleanFileName = (value: unknown) => {
  const name = String(value ?? "").split(/[\\/]/).pop()!.replace(/\s+/g, " ").trim().slice(0, 120);
  return name || "arquivo";
};

const attachmentPath = (file: { id: string; ext: string }) => join(config.attachmentsDir, `${file.id}.${file.ext}`);

const removeAttachmentFile = (file: { id: string; ext: string }) => {
  const path = attachmentPath(file);
  if (existsSync(path)) unlinkSync(path);
};

export const removeMessageAttachmentFiles = (messageId: string) => {
  for (const file of attachments.filesOfMessage(messageId)) removeAttachmentFile(file);
};

export const removeChannelAttachmentFiles = (channelId: string) => {
  for (const file of attachments.filesOfChannel(channelId)) removeAttachmentFile(file);
};

const sweepOrphans = () => {
  for (const file of attachments.orphans()) {
    attachments.remove(file.id);
    removeAttachmentFile(file);
  }
};

const imageDimensions = async (path: string) => {
  const metadata = await sharp(path).metadata();
  return { width: metadata.width ?? null, height: metadata.height ?? null };
};

export const registerAttachmentRoutes = async (app: FastifyInstance) => {
  mkdirSync(config.attachmentsDir, { recursive: true });
  sweepOrphans();
  setInterval(sweepOrphans, ORPHAN_SWEEP_MS).unref();

  app.post("/uploads", async (req, reply) => {
    const user = requireUser(req, reply);
    if (!user) return;
    const part = await req.file({ limits: { fileSize: ATTACHMENT_VIDEO_MAX_BYTES } });
    const mime = part?.mimetype.toLowerCase() ?? "";
    const isImage = isAttachmentImageMime(mime);
    const isVideo = isAttachmentVideoMime(mime);
    if (!part) return reply.code(400).send({ error: "nenhum arquivo enviado" });
    const name = cleanFileName(part.filename);
    if (isAttachmentBlocked(name)) return reply.code(400).send({ error: "esse tipo de arquivo não pode ser enviado" });
    const limit = attachmentMaxBytes(mime);
    const tooLarge = isVideo ? `vídeo acima de ${megabytes(ATTACHMENT_VIDEO_MAX_BYTES)} MB` : `arquivo acima de ${megabytes(ATTACHMENT_MAX_BYTES)} MB`;
    const file = { id: randomUUID(), ext: isImage || isVideo ? ATTACHMENT_EXT_BY_MIME[mime]! : "bin" };
    const path = attachmentPath(file);
    let size = 0;
    part.file.on("data", (chunk: Buffer) => (size += chunk.length));
    try {
      await pipeline(part.file, createWriteStream(path));
    } catch {
      removeAttachmentFile(file);
      return reply.code(400).send({ error: "o envio foi interrompido" });
    }
    if (part.file.truncated || size > limit) {
      removeAttachmentFile(file);
      return reply.code(413).send({ error: tooLarge });
    }
    let dimensions = { width: null as number | null, height: null as number | null };
    if (isImage) {
      try {
        dimensions = await imageDimensions(path);
      } catch {
        removeAttachmentFile(file);
        return reply.code(400).send({ error: "não consegui ler essa imagem" });
      }
    }
    const { ext: _ext, ...attachment } = attachments.create({ id: file.id, uploadedBy: user.id, name, mime: isImage || isVideo ? mime : mime || "application/octet-stream", ext: file.ext, size, ...dimensions });
    return attachment;
  });

  app.get("/attachments/:id/:name", async (req, reply) => {
    const { id } = req.params as { id: string; name: string };
    const row = attachments.byId(id);
    const path = row ? attachmentPath(row) : null;
    if (!row || !path || !existsSync(path)) return reply.code(404).send({ error: "anexo não existe" });
    return reply
      .header("content-type", "application/octet-stream")
      .header("content-length", row.size)
      .header("content-disposition", `attachment; filename*=UTF-8''${encodeURIComponent(row.name)}`)
      .header("x-content-type-options", "nosniff")
      .header("cache-control", "private, max-age=31536000, immutable")
      .send(createReadStream(path));
  });

  await app.register(fastifyStatic, {
    root: config.attachmentsDir,
    prefix: "/attachments/",
    decorateReply: false,
    index: false,
    list: false,
    dotfiles: "deny",
    acceptRanges: true,
    setHeaders: (reply) => reply.header("cache-control", "public, max-age=31536000, immutable"),
  });
};
