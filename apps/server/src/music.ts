import { createHash, timingSafeEqual } from "node:crypto";
import type { FastifyInstance } from "fastify";
import { WebSocket, type RawData } from "ws";
import { MUSIC_QUERY_MAX, acceptsStageAction, isBubble, sanitizeStage, type MusicAsker, type MusicCommand, type MusicFromPlayer, type MusicNotice, type MusicRoom, type MusicToPlayer, type User } from "@parrot/shared";
import { bearerToken, requireUser } from "./auth.js";
import { config } from "./config.js";
import { channels } from "./db.js";
import { createMusicToken } from "./livekit.js";
import { onVoiceChange, sendToUser, setStage, stageOf, voiceChannelOf, voiceUsersIn } from "./realtime.js";

const EMPTY_ROOM_MS = 60_000;
const MAX_MESSAGE_LENGTH = 256 * 1024;

class MusicError extends Error {
  constructor(message: string, readonly status: number) {
    super(message);
  }
}

let player: WebSocket | null = null;
let playingIn: string | null = null;
let emptyTimer: NodeJS.Timeout | null = null;

const digest = (text: string) => createHash("sha256").update(text).digest();
const isPlayer = (token: string | undefined) => Boolean(config.music.playerToken && token) && timingSafeEqual(digest(token!), digest(config.music.playerToken));

const notify = (userId: string, notice: MusicNotice) => sendToUser(userId, { type: "musicNotice", ...notice });

const tell = (message: MusicToPlayer) => {
  if (player?.readyState !== WebSocket.OPEN) throw new MusicError("A música está fora do ar. Tente daqui a pouco.", 503);
  player.send(JSON.stringify(message));
};

const askerOf = (user: User): MusicAsker => ({ id: user.id, name: user.name });

const roomOf = async (user: User): Promise<MusicRoom> => {
  const channel = channels.byId(voiceChannelOf(user.id) ?? "");
  if (!channel) throw new MusicError("Entre na sala para pedir uma música.", 409);
  const channelId = isBubble(channel) ? channel.bubble.hostChannelId : channel.id;
  return { channelId, url: config.livekit.url, token: await createMusicToken(channelId) };
};

const play = async (user: User, query: string) => {
  if (!query) throw new MusicError("Diga o nome ou o link da música.", 400);
  tell({ type: "play", room: await roomOf(user), query, by: askerOf(user) });
};

const act = (user: User, action: string) => {
  if (!playingIn) throw new MusicError("Nada tocando agora.", 409);
  tell({ type: "act", act: action, by: askerOf(user) });
};

const obey = async (user: User, command: MusicCommand) => {
  if (command.type === "play") {
    await play(user, command.query);
    notify(user.id, { tone: "info", text: `Procurando “${command.query}”.` });
  } else if (command.type === "act") act(user, command.act);
  else if (command.type === "join") tell({ type: "join", room: await roomOf(user) });
  else if (command.type === "leave") tell({ type: "leave" });
  else notify(user.id, { tone: "info", text: "A fila e os botões ficam na música, na barra da sala." });
};

export const obeyMusic = (user: User, command: MusicCommand) =>
  obey(user, command).catch((error: unknown) => {
    if (!(error instanceof MusicError)) throw error;
    notify(user.id, { tone: "error", text: error.message });
  });

export const hasMusic = () => config.extensions.includes("music");

const leaveEmptyRoom = () => {
  const empty = playingIn !== null && voiceUsersIn(playingIn).length === 0;
  if (!empty) {
    if (emptyTimer) clearTimeout(emptyTimer);
    emptyTimer = null;
  } else emptyTimer ??= setTimeout(() => {
    emptyTimer = null;
    if (player?.readyState === WebSocket.OPEN) tell({ type: "leave" });
  }, EMPTY_ROOM_MS);
};

const moveTo = (channelId: string | null) => {
  if (playingIn && playingIn !== channelId) setStage(playingIn, null);
  playingIn = channelId;
  leaveEmptyRoom();
};

const parse = (raw: RawData): MusicFromPlayer | null => {
  try {
    return JSON.parse(raw.toString()) as MusicFromPlayer;
  } catch {
    return null;
  }
};

const hear = (message: MusicFromPlayer) => {
  if (message.type === "room") moveTo(message.channelId && channels.byId(message.channelId) ? message.channelId : null);
  else if (message.type === "stage" && message.channelId === playingIn) setStage(playingIn, sanitizeStage(message.stage));
  else if (message.type === "notice") notify(message.userId, { tone: message.tone === "error" ? "error" : "info", text: String(message.text).slice(0, 300) });
};

export const registerMusicRoutes = (app: FastifyInstance) => {
  onVoiceChange(leaveEmptyRoom);

  app.get("/music/player", { websocket: true }, (socket, req) => {
    if (!isPlayer(bearerToken(req))) return socket.close(4001, "não autenticado");
    player?.close(4000, "outro tocador entrou");
    player = socket;
    socket.on("message", (raw) => {
      if (player !== socket) return;
      const message = raw.toString().length <= MAX_MESSAGE_LENGTH ? parse(raw) : null;
      if (message) hear(message);
    });
    socket.on("close", () => {
      if (player !== socket) return;
      player = null;
      moveTo(null);
    });
  });

  app.post("/music/ask", async (req, reply) => {
    const user = requireUser(req, reply);
    if (!user) return;
    const { query } = (req.body ?? {}) as { query?: unknown };
    try {
      await play(user, String(query ?? "").trim().slice(0, MUSIC_QUERY_MAX));
      return { ok: true };
    } catch (error) {
      if (error instanceof MusicError) return reply.code(error.status).send({ error: error.message });
      throw error;
    }
  });

  app.post("/voice/:id/stage/actions", async (req, reply) => {
    const user = requireUser(req, reply);
    if (!user) return;
    const { id } = req.params as { id: string };
    const { actionId } = (req.body ?? {}) as { actionId?: unknown };
    const stage = stageOf(id);
    if (!stage) return reply.code(404).send({ error: "Nada tocando nessa sala." });
    if (typeof actionId !== "string" || !acceptsStageAction(stage, actionId)) return reply.code(404).send({ error: "Essa ação não existe mais." });
    try {
      act(user, actionId);
      return { ok: true };
    } catch (error) {
      if (error instanceof MusicError) return reply.code(error.status).send({ error: error.message });
      throw error;
    }
  });
};
