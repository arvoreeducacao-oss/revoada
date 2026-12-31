import { randomUUID } from "node:crypto";
import type { FastifyInstance } from "fastify";
import { WebSocket, type RawData } from "ws";
import { STORE_GAME_CLOSE, STORE_GAME_STATE_MAX_BYTES, STORE_SERVER, mergeStoreState, parseStoreMessage, playsStoreGame, type StoreFromPlayer, type StoreGameSession, type StorePlayer, type StoreState, type StoreToPlayer, type User } from "@parrot/shared";
import { bearerToken, requireUser } from "./auth.js";
import { channels, sessions, storeGames, users } from "./db.js";
import { onVoiceChange, sendToUser, voiceChannelOf, voiceUsersIn } from "./realtime.js";
import { linkGameServer, perSecond, type GameServer } from "./store-server.js";
import { SiteError, openPage } from "./store-site.js";

const MESSAGES_PER_SECOND = 60;
const MAX_UNSENT_BYTES = 1024 * 1024;

interface Seat {
  userId: string;
  socket: WebSocket;
}

interface Match {
  session: StoreGameSession;
  maxPlayers: number;
  seats: Set<Seat>;
  told: Set<string>;
  state: StoreState;
  server: GameServer | null;
}

const matches = new Map<string, Match>();

const sees = (user: User, session: StoreGameSession) => {
  const game = storeGames.byId(session.gameId);
  return game !== undefined && playsStoreGame(user, game);
};

const announceTo = (userId: string, channelId: string, session: StoreGameSession | null) => {
  const user = users.byId(userId);
  sendToUser(userId, { type: "storeGame", channelId, session: session && user && sees(user, session) ? session : null });
};

const announce = (channelId: string, session: StoreGameSession | null) => {
  for (const userId of voiceUsersIn(channelId)) announceTo(userId, channelId, session);
};

const tellNewcomers = (match: Match) => {
  const { channelId } = match.session;
  const here = voiceUsersIn(channelId);
  for (const userId of here) if (!match.told.has(userId)) announceTo(userId, channelId, match.session);
  match.told = new Set(here);
};

const tell = (seat: Seat, message: StoreToPlayer) => {
  if (seat.socket.readyState !== WebSocket.OPEN) return;
  if (seat.socket.bufferedAmount > MAX_UNSENT_BYTES) return seat.socket.close(1013, "sua conexão está lenta");
  seat.socket.send(JSON.stringify(message));
};

const playerOf = (userId: string): StorePlayer => {
  const user = users.byId(userId);
  return { id: userId, name: user?.name.trim().split(/\s+/)[0] ?? "Alguém", avatar: user?.avatarUrl ?? null };
};

const playerIds = (match: Match) => [...new Set([...match.seats].map((seat) => seat.userId))];

const hostOf = (match: Match) => {
  const ids = playerIds(match);
  return ids.includes(match.session.hostId) ? match.session.hostId : ids[0] ?? match.session.hostId;
};

const syncPlayers = (match: Match) => {
  const ids = playerIds(match);
  if (ids.join() === match.session.players.join()) return;
  match.session = { ...match.session, players: ids, hostId: hostOf(match) };
  const message = { t: "players", players: ids.map(playerOf), host: match.session.hostId } as const;
  for (const seat of match.seats) tell(seat, message);
  match.server?.send(message);
  announce(match.session.channelId, match.session);
};

const closeMatch = (channelId: string, reason: string, code: number = STORE_GAME_CLOSE.sessionClosed) => {
  const match = matches.get(channelId);
  if (!match) return;
  matches.delete(channelId);
  match.server?.close();
  for (const seat of match.seats) seat.socket.close(code, reason);
  match.seats.clear();
  announce(channelId, null);
};

const matchesOf = (gameId: string) => [...matches.values()].filter((match) => match.session.gameId === gameId);

export const closeMatchesOf = (gameId: string, reason: string) => {
  for (const { session } of matchesOf(gameId)) closeMatch(session.channelId, reason);
};

export const announceMatchesOf = (gameId: string) => {
  for (const { session } of matchesOf(gameId)) announce(session.channelId, session);
};

const syncWithVoice = () => {
  for (const [channelId, match] of [...matches]) {
    if (voiceUsersIn(channelId).length === 0) {
      closeMatch(channelId, "a sala esvaziou");
      continue;
    }
    tellNewcomers(match);
    for (const seat of match.seats) if (voiceChannelOf(seat.userId) !== channelId) seat.socket.close(STORE_GAME_CLOSE.outsideRoom, "você saiu da sala");
  }
};

const deliver = (match: Match, message: StoreFromPlayer, from: string, sender?: Seat) => {
  if (message.t === "set") {
    const state = mergeStoreState(match.state, message.patch);
    if (JSON.stringify(state).length > STORE_GAME_STATE_MAX_BYTES) return;
    match.state = state;
    for (const seat of match.seats) tell(seat, { t: "set", patch: message.patch, from });
    return;
  }
  if (message.to === STORE_SERVER) return match.server?.send({ t: "message", from, data: message.data });
  for (const seat of match.seats) {
    if (message.to ? seat.userId === message.to : seat !== sender) tell(seat, { t: "message", from, data: message.data });
  }
};

const linkServer = (match: Match, address: string) =>
  linkGameServer({
    address,
    greeting: () => ({ t: "match", id: match.session.id, players: match.session.players.map(playerOf), host: match.session.hostId, state: match.state }),
    onMessage: (message) => deliver(match, message, STORE_SERVER),
    onLost: () => {
      if (matches.get(match.session.channelId) === match) closeMatch(match.session.channelId, "o servidor do jogo não respondeu", STORE_GAME_CLOSE.serverLost);
    },
  });

const serverAddress = async (url: string) => {
  try {
    return { address: (await openPage(url)).server };
  } catch (error) {
    if (error instanceof SiteError) return { error: error.message };
    throw error;
  }
};

export const registerMatchRoutes = (app: FastifyInstance) => {
  onVoiceChange(syncWithVoice);

  app.get("/voice/:id/store-game", async (req, reply) => {
    const user = requireUser(req, reply);
    if (!user) return;
    const { id } = req.params as { id: string };
    const session = voiceChannelOf(user.id) === id ? matches.get(id)?.session : undefined;
    return { session: session && sees(user, session) ? session : null };
  });

  app.post("/voice/:id/store-game", async (req, reply) => {
    const user = requireUser(req, reply);
    if (!user) return;
    const { id } = req.params as { id: string };
    const { gameId } = (req.body ?? {}) as { gameId?: unknown };
    const channel = channels.byId(id);
    if (!channel || channel.kind !== "voice") return reply.code(404).send({ error: "sala não existe" });
    const game = typeof gameId === "string" ? storeGames.byId(gameId) : undefined;
    if (!game || !playsStoreGame(user, game)) return reply.code(404).send({ error: "este jogo saiu da lista" });
    if (voiceChannelOf(user.id) !== id) return reply.code(409).send({ error: "entre na sala para jogar" });
    const before = matches.get(id);
    const site = before?.session.gameId === game.id ? { address: null } : await serverAddress(game.url);
    if ("error" in site) return reply.code(502).send({ error: site.error });
    if (voiceChannelOf(user.id) !== id) return reply.code(409).send({ error: "entre na sala para jogar" });
    const running = matches.get(id);
    if (running?.session.gameId === game.id) return { session: running.session };
    if (running && (running !== before || running.seats.size > 0)) return reply.code(409).send({ error: `a sala está jogando ${sees(user, running.session) ? storeGames.byId(running.session.gameId)?.name : "outro jogo"}` });
    if (running) closeMatch(id, "a sala trocou de jogo");
    const session: StoreGameSession = { id: randomUUID(), channelId: id, gameId: game.id, place: game.place, hostId: user.id, players: [] };
    const match: Match = { session, maxPlayers: game.maxPlayers, seats: new Set(), told: new Set(voiceUsersIn(id)), state: {}, server: null };
    matches.set(id, match);
    if (site.address) match.server = linkServer(match, site.address);
    announce(id, session);
    return { session };
  });

  app.delete("/voice/:id/store-game", async (req, reply) => {
    const user = requireUser(req, reply);
    if (!user) return;
    const { id } = req.params as { id: string };
    const match = matches.get(id);
    if (!match) return { ok: true };
    if (voiceChannelOf(user.id) !== id && !user.isAdmin) return reply.code(409).send({ error: "entre na sala para fechar o jogo" });
    if (match.session.hostId !== user.id && match.seats.size > 0 && !user.isAdmin) return reply.code(403).send({ error: "só quem abriu o jogo pode fechar" });
    closeMatch(id, "quem abriu fechou o jogo");
    return { ok: true };
  });

  app.get("/voice/:id/store-game/ws", { websocket: true }, (socket, req) => {
    const { id } = req.params as { id: string };
    const token = bearerToken(req);
    const user = token ? sessions.resolve(token) : undefined;
    if (!user) return socket.close(STORE_GAME_CLOSE.unauthorized, "entre na Revoada de novo");
    const match = matches.get(id);
    if (!match || !sees(user, match.session)) return socket.close(STORE_GAME_CLOSE.sessionClosed, "o jogo desta sala foi fechado");
    if (voiceChannelOf(user.id) !== id) return socket.close(STORE_GAME_CLOSE.outsideRoom, "entre na sala para jogar");
    if (!playerIds(match).includes(user.id) && playerIds(match).length >= match.maxPlayers) return socket.close(STORE_GAME_CLOSE.full, "a partida está cheia");
    const seat: Seat = { userId: user.id, socket };
    const older = [...match.seats].filter((other) => other.userId === user.id);
    match.seats.add(seat);
    for (const other of older) {
      match.seats.delete(other);
      other.socket.close(STORE_GAME_CLOSE.openedElsewhere, "você abriu o jogo em outro lugar");
    }
    const allowed = perSecond(MESSAGES_PER_SECOND);
    socket.on("message", (raw: RawData) => {
      const message = match.seats.has(seat) && allowed() ? parseStoreMessage(raw.toString()) : null;
      if (message) deliver(match, message, user.id, seat);
    });
    socket.on("error", () => socket.terminate());
    socket.on("close", () => {
      if (match.seats.delete(seat) && matches.get(id) === match) syncPlayers(match);
    });
    tell(seat, { t: "welcome", me: user.id, players: playerIds(match).map(playerOf), host: hostOf(match), state: match.state });
    syncPlayers(match);
  });
};
