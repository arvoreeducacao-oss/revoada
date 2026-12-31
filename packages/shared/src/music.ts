export const MUSIC_ID = "music";
export const MUSIC_QUERY_MAX = 500;

export const MUSIC_ACTS = ["pause", "resume", "back10", "forward10", "skip", "stop", "radio"] as const;
export type MusicAct = (typeof MUSIC_ACTS)[number];

export type MusicCommand = { type: "play"; query: string } | { type: "act"; act: MusicAct } | { type: "join" } | { type: "leave" } | { type: "help" };

const ACT_WORDS: Record<string, MusicAct> = {
  pausa: "pause",
  continua: "resume",
  resume: "resume",
  volta10: "back10",
  voltar10: "back10",
  avanca10: "forward10",
  avancar10: "forward10",
  pula: "skip",
  skip: "skip",
  proxima: "skip",
  para: "stop",
  stop: "stop",
  radio: "radio",
};
const PLAY_WORDS = ["play", "p", "toca"];
const LEAVE_WORDS = ["sai", "sair"];
const HELP_WORDS = ["fila", "ajuda"];

const fold = (word: string) => word.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();

export const musicCommandOf = (content: string): MusicCommand | null => {
  const [, typed, rest = ""] = content.trim().match(/^!(\S+)(?:\s+([\s\S]*))?$/) ?? [];
  if (!typed) return null;
  const word = fold(typed);
  if (PLAY_WORDS.includes(word)) return { type: "play", query: rest.trim().slice(0, MUSIC_QUERY_MAX) };
  if (Object.hasOwn(ACT_WORDS, word)) return { type: "act", act: ACT_WORDS[word]! };
  if (word === "entra") return { type: "join" };
  if (LEAVE_WORDS.includes(word)) return { type: "leave" };
  return HELP_WORDS.includes(word) ? { type: "help" } : null;
};

export interface MusicRoom {
  channelId: string;
  url: string;
  token: string;
}

export interface MusicAsker {
  id: string;
  name: string;
}

export type MusicToPlayer =
  | { type: "play"; room: MusicRoom; query: string; by: MusicAsker }
  | { type: "act"; act: string; by: MusicAsker }
  | { type: "join"; room: MusicRoom }
  | { type: "leave" };

export type MusicFromPlayer =
  | { type: "room"; channelId: string | null }
  | { type: "stage"; channelId: string; stage: unknown }
  | { type: "notice"; userId: string; tone: MusicNotice["tone"]; text: string };

export interface MusicNotice {
  tone: "info" | "error";
  text: string;
}
