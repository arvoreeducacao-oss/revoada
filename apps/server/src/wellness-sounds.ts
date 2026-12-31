import { createReadStream, existsSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import type { FastifyInstance } from "fastify";
import { NO_WELLNESS_SOUNDS, WELLNESS_KINDS, wellnessSoundPath, wellnessSoundsIn } from "@parrot/shared";
import { config } from "./config.js";

const directory = config.wellnessSoundsDir;

export const wellnessSounds = existsSync(directory) ? wellnessSoundsIn(readdirSync(directory)) : NO_WELLNESS_SOUNDS;

const known = new Set(WELLNESS_KINDS.flatMap((kind) => wellnessSounds[kind]));

export const registerWellnessSoundRoutes = (app: FastifyInstance) => {
  app.get(wellnessSoundPath(":sound"), async (req, reply) => {
    const { sound } = req.params as { sound: string };
    if (!known.has(sound)) return reply.code(404).send({ error: "som não existe" });
    const path = join(directory, `${sound}.mp3`);
    return reply.header("content-type", "audio/mpeg").header("content-length", statSync(path).size).header("cache-control", "public, max-age=86400").send(createReadStream(path));
  });
};
