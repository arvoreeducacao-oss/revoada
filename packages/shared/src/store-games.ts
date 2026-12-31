export type StoreGameStatus = "waiting" | "approved" | "refused";

export interface StoreGameDetails {
  name: string;
  description: string;
  minPlayers: number;
  maxPlayers: number;
}

export interface StoreGame extends StoreGameDetails {
  id: string;
  place: string;
  url: string;
  cover: string | null;
  author: { id: string; name: string };
  status: StoreGameStatus;
  review: { by: string; at: string; note: string } | null;
}

export interface StoreGameSession {
  id: string;
  channelId: string;
  gameId: string;
  place: string;
  hostId: string;
  players: string[];
}

export interface StorePlayer {
  id: string;
  name: string;
  avatar: string | null;
}

export type StoreState = Record<string, unknown>;

export const STORE_GAME_NAME_MAX = 40;
export const STORE_GAME_DESCRIPTION_MAX = 140;
export const STORE_GAME_NOTE_MAX = 200;
export const STORE_GAME_PLAYERS_MAX = 20;
export const STORE_GAME_MESSAGE_MAX_BYTES = 32 * 1024;
export const STORE_GAME_STATE_MAX_BYTES = 256 * 1024;
export const STORE_GAME_SAVE_MAX_BYTES = 200 * 1024;
export const STORE_GAME_RECORDING_MAX_MS = 60_000;

export const STORE_GAME_GUIDE_PATH = "/store-games/guide.md";
export const STORE_GAME_PLAY_PATH = "/store-games/play/";

export const STORE_GAME_CLOSE = {
  left: 4000,
  unauthorized: 4001,
  outsideRoom: 4003,
  sessionClosed: 4004,
  full: 4008,
  openedElsewhere: 4009,
  serverLost: 4010,
} as const;

export const STORE_SERVER = "server";

export const STORE_FRAME_READY = "revoada:ready";
export const STORE_FRAME_PORT = "revoada:port";

export type StoreFromPlayer = { t: "send"; data: unknown; to?: string } | { t: "set"; patch: StoreState };
export type StoreToPlayer =
  | { t: "welcome"; me: string; players: StorePlayer[]; host: string; state: StoreState }
  | { t: "players"; players: StorePlayer[]; host: string }
  | { t: "message"; from: string; data: unknown }
  | { t: "set"; patch: StoreState; from: string };
export type StoreToServer =
  | { t: "match"; id: string; players: StorePlayer[]; host: string; state: StoreState }
  | { t: "players"; players: StorePlayer[]; host: string }
  | { t: "message"; from: string; data: unknown };
export type StoreFromFrame = StoreFromPlayer | { t: "save"; items: Record<string, string> } | { t: "leave" } | { t: "record"; ms: number } | { t: "stopRecording" };
export type StoreToFrame = StoreToPlayer | { t: "recording"; ms: number; level: number } | { t: "recorded"; audio: Blob | null; ms: number };

const trimmedUrl = (serverUrl: string) => serverUrl.replace(/\/+$/, "");

export const storeGameUrl = (serverUrl: string, place: string, path = "") => `${trimmedUrl(serverUrl)}${STORE_GAME_PLAY_PATH}${place}/${path}`;

export const storeGameSocketUrl = (serverUrl: string, channelId: string, token: string) =>
  `${trimmedUrl(serverUrl).replace(/^http/, "ws")}/voice/${encodeURIComponent(channelId)}/store-game/ws?token=${encodeURIComponent(token)}`;

export const storeGameWillReopen = (code: number) => code < 4000;

export const seesStoreGame = (user: { id: string; isAdmin?: boolean }, game: Pick<StoreGame, "author" | "status">) =>
  game.status === "approved" || game.author.id === user.id || (game.status === "waiting" && user.isAdmin === true);

export const playsStoreGame = (user: { id: string; isAdmin?: boolean }, game: Pick<StoreGame, "author" | "status">) => game.status !== "refused" && seesStoreGame(user, game);

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null && !Array.isArray(value);

export const mergeStoreState = (state: StoreState, patch: StoreState): StoreState => {
  const next = { ...state, ...patch };
  for (const key of Object.keys(patch)) if (patch[key] === null) delete next[key];
  return next;
};

export const parseStoreMessage = (text: string, maxBytes = STORE_GAME_MESSAGE_MAX_BYTES): StoreFromPlayer | null => {
  if (text.length > maxBytes) return null;
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch {
    return null;
  }
  if (!isRecord(value)) return null;
  if (value.t === "set" && isRecord(value.patch)) return { t: "set", patch: value.patch };
  if (value.t === "send" && "data" in value) return typeof value.to === "string" ? { t: "send", data: value.data, to: value.to } : { t: "send", data: value.data };
  return null;
};

const peopleIn = (value: unknown, fallback: number) => {
  const number = Math.round(Number(value));
  return Number.isFinite(number) && number > 0 ? Math.min(number, STORE_GAME_PLAYERS_MAX) : fallback;
};

export const oneLine = (value: unknown, max: number) => (typeof value === "string" ? value.replace(/\s+/g, " ").trim().slice(0, max).trim() : "");

export const storeGameDetails = (value: Record<string, unknown>, title = ""): StoreGameDetails => {
  const minPlayers = peopleIn(value.minPlayers, 1);
  return {
    name: oneLine(value.name, STORE_GAME_NAME_MAX) || oneLine(title, STORE_GAME_NAME_MAX),
    description: oneLine(value.description, STORE_GAME_DESCRIPTION_MAX),
    minPlayers,
    maxPlayers: Math.max(minPlayers, peopleIn(value.maxPlayers, 8)),
  };
};

export const playersLabel = ({ minPlayers, maxPlayers }: Pick<StoreGame, "minPlayers" | "maxPlayers">) => {
  if (minPlayers !== maxPlayers) return `De ${minPlayers} a ${maxPlayers} pessoas`;
  return minPlayers === 1 ? "Para uma pessoa" : `Para ${minPlayers} pessoas`;
};
