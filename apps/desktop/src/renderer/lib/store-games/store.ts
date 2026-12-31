import { useSyncExternalStore } from "react";
import { STORE_GAME_SAVE_MAX_BYTES, storeGameSocketUrl, type StoreGame, type StoreGameSession } from "@parrot/shared";
import { api, onStoreGameEvent } from "../api";
import { hasExtension } from "../extensions";
import { gameStore } from "../game-store";
import { showNotice } from "../rooms";
import { getState as getAppState, subscribe as subscribeApp } from "../store";
import { getVoiceState, subscribeVoice } from "../voice";
import type { FrameEnd } from "./bridge";
import { gameMic } from "./mic";

const REOPEN_DELAY_MS = 1_500;
const MAX_REOPENS = 8;
const SAVE_KEY = "revoada.game.";

export interface StoreGamesState {
  games: StoreGame[] | null;
  session: StoreGameSession | null;
  hidden: boolean;
  playing: boolean;
  frameKey: number;
}

const idle = { session: null, hidden: false, playing: false } as const;

let state: StoreGamesState = { ...idle, games: null, frameKey: 0 };
let trackedChannel: string | null = null;
let socketWasConnected = getAppState().wsConnected;
let reopens = 0;
let reopenTimer: ReturnType<typeof setTimeout> | null = null;
const listeners = new Set<() => void>();

const emit = (next: Partial<StoreGamesState>) => {
  state = { ...state, ...next };
  listeners.forEach((listener) => listener());
};

export const useStoreGames = () =>
  useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    () => state,
  );

export const useRoomGame = (channelId: string | null) => {
  const { session, hidden, playing } = useStoreGames();
  const live = channelId !== null && session?.channelId === channelId;
  return { live, shown: live && !hidden, mounted: live && (!hidden || playing) };
};

const isOn = () => hasExtension(getAppState().extensions, "store");
const nameOf = (userId: string) => getAppState().users[userId]?.name.split(" ")[0] ?? "Alguém";
export const waitsForMe = (game: StoreGame) => getAppState().me?.isAdmin === true && game.status === "waiting";
const gameOf = (session: StoreGameSession) => state.games?.find((game) => game.id === session.gameId);
const fail = (error: unknown) => showNotice({ tone: "error", text: `Não deu para abrir o jogo: ${(error as Error).message}.` });

const stopReopening = () => {
  if (reopenTimer) clearTimeout(reopenTimer);
  reopenTimer = null;
  reopens = 0;
};

const clear = () => {
  stopReopening();
  if (state.session || state.playing) emit(idle);
};

const play = () => {
  stopReopening();
  emit({ playing: true, hidden: false, frameKey: state.frameKey + 1 });
};

const tellNews = (before: StoreGame[] | null, games: StoreGame[]) => {
  const me = getAppState().me?.id;
  const was = (game: StoreGame) => before?.find((other) => other.id === game.id);
  const arrived = games.filter((game) => waitsForMe(game) && game.author.id !== me && !(was(game)?.status === "waiting" && was(game)?.url === game.url));
  if (arrived.length > 0) {
    const text = arrived.length === 1 ? `${nameOf(arrived[0]!.author.id)} mandou ${arrived[0]!.name} para você aprovar.` : `${arrived.length} jogos esperam a sua aprovação.`;
    showNotice({ tone: "info", text, action: { label: "Ver", run: gameStore.open } });
  }
  const answered = games.find((game) => game.author.id === me && game.status !== "waiting" && was(game)?.status === "waiting");
  if (answered) showNotice({ tone: "info", text: answered.status === "approved" ? `${answered.name} foi aprovado e já está nos jogos.` : `${answered.name} não foi aprovado.`, action: { label: "Ver", run: gameStore.open } });
};

const load = async () => {
  const { games } = await api.storeGames();
  const before = state.games;
  emit({ games });
  tellNews(before, games);
};

const reload = () => {
  if (isOn() && (state.games || getAppState().me?.isAdmin)) void load().catch(() => undefined);
};

const receive = async (session: StoreGameSession | null) => {
  const previous = state.session;
  const me = getAppState().me?.id ?? null;
  if (!session) {
    if (previous && previous.hostId !== me) showNotice({ tone: "info", text: `${gameOf(previous)?.name ?? "O jogo"} foi fechado.` });
    clear();
    return;
  }
  if (previous?.id === session.id) {
    emit({ session });
    return;
  }
  stopReopening();
  emit({ session, playing: false, hidden: session.hostId !== me && state.hidden });
  if (!gameOf(session)) await load().catch(() => undefined);
  if (session.hostId !== me && state.session?.id === session.id) showNotice({ tone: "info", text: `${nameOf(session.hostId)} abriu ${gameOf(session)?.name ?? "um jogo"} na sala.`, action: { label: "Jogar", run: () => storeGames.join() } });
};

const refresh = async (channelId: string) => {
  if (!isOn()) return;
  try {
    const { session } = await api.storeSession(channelId);
    if (trackedChannel === channelId && (session || state.session)) await receive(session);
  } catch {}
};

onStoreGameEvent((event) => {
  if (event.type === "storeGames") reload();
  else if (event.channelId === getVoiceState().channelId) void receive(event.session);
});

subscribeVoice(() => {
  const { channelId } = getVoiceState();
  if (channelId === trackedChannel) return;
  trackedChannel = channelId;
  clear();
  if (channelId) void refresh(channelId);
});

subscribeApp(() => {
  const connected = getAppState().wsConnected;
  if (connected && !socketWasConnected) {
    reload();
    if (trackedChannel) void refresh(trackedChannel);
  }
  socketWasConnected = connected;
});

export const savedItems = (gameId: string): Record<string, string> => {
  try {
    return JSON.parse(localStorage.getItem(SAVE_KEY + gameId) ?? "{}") as Record<string, string>;
  } catch {
    return {};
  }
};

export const storeGames = {
  load,
  async open(gameId: string) {
    const { channelId } = getVoiceState();
    if (!channelId) return;
    if (state.session?.gameId === gameId && state.playing) {
      emit({ hidden: false });
      return;
    }
    try {
      const { session } = await api.openStoreGame(channelId, gameId);
      if (trackedChannel !== channelId) return;
      emit({ session });
      play();
    } catch (error) {
      if (state.session) emit({ hidden: false });
      fail(error);
    }
  },
  show() {
    emit({ hidden: false });
  },
  join() {
    if (state.session) play();
  },
  hide() {
    gameMic.stop();
    emit({ hidden: true });
  },
  leave() {
    stopReopening();
    emit({ playing: false, hidden: true });
  },
  openSocket() {
    const { serverUrl, token } = getAppState();
    return new WebSocket(storeGameSocketUrl(serverUrl, state.session?.channelId ?? "", token ?? ""));
  },
  save(gameId: string, items: Record<string, string>) {
    const text = JSON.stringify(items);
    if (text.length > STORE_GAME_SAVE_MAX_BYTES) return;
    try {
      localStorage.setItem(SAVE_KEY + gameId, text);
    } catch {}
  },
  ended(end: FrameEnd) {
    if (end.kind === "left") return storeGames.leave();
    if (end.kind === "refused" || reopens >= MAX_REOPENS) {
      stopReopening();
      emit({ playing: false });
      fail(new Error(end.kind === "refused" ? end.reason : "a conexão caiu"));
      return;
    }
    if (reopenTimer) return;
    reopens += 1;
    reopenTimer = setTimeout(() => {
      reopenTimer = null;
      if (state.playing) emit({ frameKey: state.frameKey + 1 });
    }, REOPEN_DELAY_MS);
  },
  connected: stopReopening,
  async close() {
    const channelId = state.session?.channelId;
    if (!channelId) return;
    try {
      await api.closeStoreGame(channelId);
    } catch (error) {
      showNotice({ tone: "error", text: `Não deu para fechar o jogo: ${(error as Error).message}.` });
    }
  },
};
