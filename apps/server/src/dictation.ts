import { randomBytes } from "node:crypto";
import type { FastifyInstance } from "fastify";
import { requireUser } from "./auth.js";
import { dictationKeys } from "./db.js";
import { sendToUser } from "./realtime.js";

const newDictationKey = () => `pdk_${randomBytes(32).toString("base64url")}`;

export const registerDictationRoutes = (app: FastifyInstance) => {
  app.get("/me/dictation-key", async (req, reply) => {
    const user = requireUser(req, reply);
    if (!user) return;
    return { active: dictationKeys.exists(user.id) };
  });

  app.post("/me/dictation-key", async (req, reply) => {
    const user = requireUser(req, reply);
    if (!user) return;
    const key = newDictationKey();
    dictationKeys.replace(user.id, key);
    return { key };
  });

  app.delete("/me/dictation-key", async (req, reply) => {
    const user = requireUser(req, reply);
    if (!user) return;
    dictationKeys.revoke(user.id);
    return { ok: true };
  });

  app.post("/dictation", async (req, reply) => {
    const key = /^bearer (.+)$/i.exec(req.headers.authorization ?? "")?.[1];
    const userId = key ? dictationKeys.userOf(key) : undefined;
    if (!userId) return reply.code(401).send({ error: "chave de ditado inválida" });
    const { listening } = (req.body ?? {}) as { listening?: unknown };
    if (typeof listening !== "boolean") return reply.code(400).send({ error: "listening precisa ser true ou false" });
    return { delivered: sendToUser(userId, { type: "dictation", listening }) };
  });
};
