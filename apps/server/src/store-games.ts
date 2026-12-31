import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import { STORE_GAME_GUIDE_PATH, STORE_GAME_NOTE_MAX, STORE_GAME_PLAY_PATH, oneLine, seesStoreGame, storeGameDetails, type StoreGame, type User } from "@parrot/shared";
import { requireUser } from "./auth.js";
import { storeGames } from "./db.js";
import { broadcast } from "./realtime.js";
import { announceMatchesOf, closeMatchesOf, registerMatchRoutes } from "./store-matches.js";
import { SiteError, askSite, headersToPass, kindOf, moveInto, openPage, pathInSite, readText, redirectOf, siteAddress, withFirstScript } from "./store-site.js";

const asset = (name: string) => readFileSync(resolve(import.meta.dirname, "../assets", name));
const SDK = asset("revoada.js").toString();
const GUIDE = asset("game-guide.md");
const REWRITTEN = ["content-length", "etag", "last-modified"];

const gameIdOf = (req: FastifyRequest) => (req.params as { gameId: string }).gameId;
const bodyOf = (req: FastifyRequest) => (req.body ?? {}) as Record<string, unknown>;

const policyFor = (host: string, home: string) => {
  const own = `${host}${home}`;
  return [
    "default-src 'none'",
    `script-src ${own} 'unsafe-inline' 'unsafe-eval' 'wasm-unsafe-eval' blob: data:`,
    `style-src ${own} 'unsafe-inline' data:`,
    `img-src ${own} ${host}/avatars/ https://*.googleusercontent.com data: blob:`,
    `media-src ${own} data: blob:`,
    `font-src ${own} data:`,
    `connect-src ${own} data: blob:`,
    `worker-src ${own} blob:`,
    `frame-src ${own} blob: data:`,
    "base-uri 'none'",
    "form-action 'none'",
    "sandbox allow-scripts allow-forms allow-pointer-lock",
  ].join("; ");
};

const passSite = async (game: StoreGame, home: string, asked: string, req: FastifyRequest, reply: FastifyReply) => {
  const site = siteAddress(game.url);
  const entry = pathInSite(site);
  if (!asked && entry) return reply.redirect(home + entry);
  const target = new URL(`${site.origin}/${asked}`);
  const answer = await askSite(target, req.headers, req.method);
  const next = redirectOf(answer, target);
  if (next) {
    answer.destroy();
    if (next.origin !== site.origin) throw new SiteError("o jogo pediu um endereço fora do site dele");
    return reply.redirect(home + pathInSite(next));
  }
  const kind = kindOf(answer);
  reply.code(answer.statusCode ?? 502).headers(headersToPass(answer));
  if (kind === "file" || answer.statusCode !== 200 || req.method === "HEAD") return reply.send(answer);
  const text = moveInto(await readText(answer), kind, site.origin, home);
  for (const name of REWRITTEN) reply.removeHeader(name);
  if (kind === "style") return reply.send(text);
  return reply.type("text/html; charset=utf-8").send(withFirstScript(text, `<script data-home="${home}" data-site="${site.origin}">${SDK}</script>`));
};

const play = async (req: FastifyRequest, reply: FastifyReply) => {
  const { place } = req.params as { place: string };
  const game = storeGames.byId(place.split(".")[0]!);
  const home = `${STORE_GAME_PLAY_PATH}${game?.place}/`;
  if (!game || game.status === "refused" || !req.url.startsWith(home)) return reply.code(404).type("text/plain; charset=utf-8").send("Este jogo saiu da lista.");
  if (req.headers["sec-fetch-dest"] === "document") return reply.code(403).type("text/plain; charset=utf-8").send("Este jogo só abre dentro da Revoada.");
  reply.headers({ "content-security-policy": policyFor(req.host, home), "access-control-allow-origin": "*", "cache-control": "no-cache", "x-content-type-options": "nosniff", "referrer-policy": "no-referrer" });
  const asked = req.url.slice(home.length);
  try {
    return await passSite(game, home, asked, req, reply);
  } catch (error) {
    if (!(error instanceof SiteError)) throw error;
    req.log.warn({ err: error, gameId: game.id }, "o site do jogo não respondeu");
    return reply.code(502).header("cache-control", "no-store").type("text/plain; charset=utf-8").send(`Não deu para abrir o jogo: ${error.message}.`);
  }
};

const ownedGame = (user: User, gameId: string, reply: FastifyReply) => {
  const game = storeGames.byId(gameId);
  if (!game || !seesStoreGame(user, game)) {
    void reply.code(404).send({ error: "este jogo saiu da lista" });
    return null;
  }
  if (game.author.id === user.id || user.isAdmin) return game;
  void reply.code(403).send({ error: "só quem mandou o jogo pode mudar" });
  return null;
};

const orRefuse = async (reply: FastifyReply, work: () => Promise<StoreGame | null>) => {
  try {
    const game = await work();
    if (!game) return reply.code(400).send({ error: "o jogo precisa de um nome" });
    broadcast({ type: "storeGames" });
    return { game };
  } catch (error) {
    if (error instanceof SiteError) return reply.code(400).send({ error: error.message });
    throw error;
  }
};

export const registerStoreGameRoutes = async (app: FastifyInstance) => {
  registerMatchRoutes(app);

  app.get(STORE_GAME_GUIDE_PATH, async (_req, reply) => reply.type("text/markdown; charset=utf-8").send(GUIDE));
  app.get(`${STORE_GAME_PLAY_PATH}:place/*`, play);

  app.get("/store-games", async (req, reply) => {
    const user = requireUser(req, reply);
    if (!user) return;
    return { games: storeGames.all().filter((game) => seesStoreGame(user, game)) };
  });

  app.post("/store-games", async (req, reply) => {
    const user = requireUser(req, reply);
    if (!user) return;
    const body = bodyOf(req);
    return orRefuse(reply, async () => {
      const page = await openPage(String(body.url ?? ""));
      const details = storeGameDetails(body, page.title);
      return details.name ? storeGames.create({ ...details, url: page.url, cover: page.cover }, user.id) : null;
    });
  });

  app.patch("/store-games/:gameId", async (req, reply) => {
    const user = requireUser(req, reply);
    if (!user) return;
    const game = ownedGame(user, gameIdOf(req), reply);
    if (!game) return;
    const body = bodyOf(req);
    return orRefuse(reply, async () => {
      const again = game.status === "refused" || siteAddress(String(body.url ?? "")).href !== game.url;
      const page = again ? await openPage(String(body.url)) : { url: game.url, cover: game.cover, title: game.name };
      const details = storeGameDetails(body, page.title);
      if (!details.name) return null;
      const saved = storeGames.update(game.id, { ...details, url: page.url, cover: page.cover }, user.id, again);
      if (again) closeMatchesOf(game.id, "o endereço do jogo mudou");
      return saved;
    });
  });

  app.post("/store-games/:gameId/review", async (req, reply) => {
    const user = requireUser(req, reply);
    if (!user) return;
    if (!user.isAdmin) return reply.code(403).send({ error: "só quem administra a Revoada aprova jogos" });
    const { approve, url, note } = bodyOf(req);
    const game = storeGames.byId(gameIdOf(req));
    if (game?.status !== "waiting") return reply.code(409).send({ error: "este jogo não está mais esperando aprovação" });
    if (typeof approve !== "boolean" || url !== game.url) return reply.code(409).send({ error: "o endereço mudou; veja o jogo de novo" });
    const reviewed = storeGames.review(game.id, approve ? "approved" : "refused", user.id, oneLine(note, STORE_GAME_NOTE_MAX));
    if (approve) announceMatchesOf(game.id);
    else closeMatchesOf(game.id, "o jogo não foi aprovado");
    broadcast({ type: "storeGames" });
    return { game: reviewed };
  });

  app.delete("/store-games/:gameId", async (req, reply) => {
    const user = requireUser(req, reply);
    if (!user) return;
    const game = ownedGame(user, gameIdOf(req), reply);
    if (!game) return;
    closeMatchesOf(game.id, "o jogo saiu da lista");
    storeGames.remove(game.id, user.id);
    broadcast({ type: "storeGames" });
    return { ok: true };
  });
};
