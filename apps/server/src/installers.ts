import { createHmac, timingSafeEqual } from "node:crypto";
import { readFile, stat } from "node:fs/promises";
import { join } from "node:path";
import type { FastifyInstance, FastifyRequest } from "fastify";
import fastifyStatic from "@fastify/static";
import { INSTALLERS_PATH, INSTALLER_FILES_PATH, installerTargetOf, type Installer, type Installers } from "@parrot/shared";
import { bearerToken, requireUser } from "./auth.js";
import { config } from "./config.js";
import { sessions } from "./db.js";

const FEEDS = ["latest-mac.yml", "latest-linux.yml"];
const SERVED_FILE = /^\w[\w.-]*\.(yml|dmg|zip|AppImage|deb|rpm|blockmap)$/;
const LINK_LIFE_MS = 10 * 60 * 1000;

const signatureOf = (file: string, until: number) => createHmac("sha256", config.sessionSecret).update(`installer ${until} ${file}`).digest("base64url");

const linkTo = (file: string, now = Date.now()) => {
  const until = now + LINK_LIFE_MS;
  return `${INSTALLER_FILES_PATH}/${encodeURIComponent(file)}?ticket=${until}.${signatureOf(file, until)}`;
};

const ticketOpens = (ticket: unknown, file: string, now = Date.now()) => {
  const [, digits, signature] = /^(\d{13})\.([\w-]{43})$/.exec(String(ticket ?? "")) ?? [];
  if (!digits || !signature || Number(digits) < now) return false;
  return timingSafeEqual(Buffer.from(signature), Buffer.from(signatureOf(file, Number(digits))));
};

const mayDownload = (req: FastifyRequest) => {
  const session = bearerToken(req);
  if (session && sessions.resolve(session)) return true;
  return ticketOpens((req.query as { ticket?: unknown }).ticket, (req.params as { "*": string })["*"]);
};

const publishedIn = async (feed: string) => {
  const text = await readFile(join(config.installersDir, feed), "utf8").catch(() => "");
  const version = /^version: (\S+)$/m.exec(text)?.[1] ?? null;
  const files = [...text.matchAll(/^\s+- url: (\S+)$/gm)].map((match) => match[1]!).filter((file) => SERVED_FILE.test(file));
  return { version, files };
};

const installerFrom = async (file: string): Promise<Installer[]> => {
  const target = installerTargetOf(file);
  const found = target ? await stat(join(config.installersDir, file)).catch(() => null) : null;
  return target && found ? [{ target, size: found.size, url: linkTo(file) }] : [];
};

const readInstallers = async (): Promise<Installers> => {
  if (!config.installersDir) return { version: null, files: [] };
  const feeds = await Promise.all(FEEDS.map(publishedIn));
  const files = await Promise.all(feeds.flatMap((feed) => feed.files).map(installerFrom));
  return { version: feeds.find((feed) => feed.version)?.version ?? null, files: files.flat() };
};

export const registerInstallerRoutes = async (app: FastifyInstance) => {
  app.get(INSTALLERS_PATH, async (req, reply) => {
    if (!requireUser(req, reply)) return;
    return reply.header("cache-control", "no-store").send(await readInstallers());
  });

  if (!config.installersDir) return;

  await app.register(async (files) => {
    files.addHook("onRequest", async (req, reply) => {
      if (!mayDownload(req)) return reply.code(401).send({ error: "entre na Revoada para baixar o app" });
    });
    await files.register(fastifyStatic, {
      root: config.installersDir,
      prefix: `${INSTALLER_FILES_PATH}/`,
      decorateReply: false,
      index: false,
      list: false,
      dotfiles: "deny",
      acceptRanges: true,
      cacheControl: false,
      allowedPath: (path) => SERVED_FILE.test(path.replace(/^\//, "")),
      setHeaders: (reply, path) => {
        reply.header("cache-control", "private, no-store");
        reply.header("x-content-type-options", "nosniff");
        if (!path.endsWith(".yml")) reply.header("content-disposition", "attachment");
      },
    });
  });
};
