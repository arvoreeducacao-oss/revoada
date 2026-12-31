import { DEFAULT_AWAY_ROOM, homeRoomOf } from "@parrot/shared";
import { mentionsUser } from "./markup";
import { notifyMention } from "./notify";
import { NEWS_VIEW, applyNewsEdition, applyNewsSeen, loadNews } from "./news";
import { NO_WELLNESS_SOUNDS, STORE_GAME_GUIDE_PATH, type StoreGame, type StoreGameSession, type Attachment, type Channel, type ChannelMediaItem, type ChannelMediaKind, type ClientEvent, type Message, type ServerEvent, type Sound, type StageEvent, type User, type VoiceParticipant, type VoiceStage, type WellnessKind, type WellnessRoom } from "@parrot/shared";
import { showNotice } from "./notice";
import { getState, setState, wellnessRoomFromServer } from "./store";
import { hasExtension } from "./extensions";

const STORAGE = { token: "parrot.token", serverUrl: "parrot.serverUrl", channel: "parrot.activeChannel", talk: "parrot.talkTitle", me: "parrot.me" };

type KnownMe = Pick<User, "id" | "name" | "avatarUrl" | "profile">;

const knownMe = (): KnownMe | null => {
  try {
    return JSON.parse(localStorage.getItem(STORAGE.me) ?? "null") as KnownMe | null;
  } catch {
    return null;
  }
};

export const storage = {
  load: () => ({ token: localStorage.getItem(STORAGE.token), serverUrl: localStorage.getItem(STORAGE.serverUrl), channel: localStorage.getItem(STORAGE.channel), talk: localStorage.getItem(STORAGE.talk), me: knownMe() }),
  saveToken: (token: string | null) => {
    if (token) return localStorage.setItem(STORAGE.token, token);
    localStorage.removeItem(STORAGE.token);
    localStorage.removeItem(STORAGE.me);
  },
  saveMe: ({ id, name, avatarUrl, profile }: User) => localStorage.setItem(STORAGE.me, JSON.stringify({ id, name, avatarUrl, profile })),
  saveServerUrl: (url: string) => localStorage.setItem(STORAGE.serverUrl, url),
  saveChannel: (id: string, talk: string | null) => {
    localStorage.setItem(STORAGE.channel, id);
    if (talk) localStorage.setItem(STORAGE.talk, talk);
    else localStorage.removeItem(STORAGE.talk);
  },
};

export class ApiError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

export class UploadAborted extends Error {}

export const http = async <T>(path: string, init: { method?: string; body?: unknown } = {}): Promise<T> => {
  const { serverUrl, token } = getState();
  const response = await fetch(`${serverUrl}${path}`, {
    method: init.method ?? "GET",
    headers: { ...(init.body === undefined ? {} : { "content-type": "application/json" }), ...(token ? { authorization: `Bearer ${token}` } : {}) },
    body: init.body === undefined ? undefined : JSON.stringify(init.body),
  });
  if (!response.ok) {
    const body = await response.json().catch(() => ({ error: response.statusText }));
    throw new ApiError(response.status, body.error ?? response.statusText);
  }
  return response.json() as Promise<T>;
};

const authHeaders = (): Record<string, string> => {
  const { token } = getState();
  return token ? { authorization: `Bearer ${token}` } : {};
};

const failure = async (response: Response) => {
  const body = await response.json().catch(() => ({ error: response.statusText }));
  return new ApiError(response.status, body.error ?? response.statusText);
};

export interface StoreGameFields {
  url: string;
  name: string;
  description: string;
  minPlayers: string;
  maxPlayers: string;
}

export const api = {
  me: () => http<{ id: string; email: string; name: string; avatarUrl: string | null }>("/me"),
  dictationKey: () => http<{ active: boolean }>("/me/dictation-key"),
  createDictationKey: () => http<{ key: string }>("/me/dictation-key", { method: "POST" }),
  deleteDictationKey: () => http<{ ok: true }>("/me/dictation-key", { method: "DELETE" }),
  messages: (channelId: string, before?: string) => http<Message[]>(`/channels/${channelId}/messages${before ? `?before=${before}` : ""}`),
  channelMedia: (channelId: string, kind: ChannelMediaKind, before?: string) => http<ChannelMediaItem[]>(`/channels/${channelId}/media?kind=${kind}${before ? `&before=${before}` : ""}`),
  sendMessage: (channelId: string, content: string, replyTo: string | null = null, attachmentIds: string[] = []) => http<Message>(`/channels/${channelId}/messages`, { method: "POST", body: { content, replyTo, attachmentIds } }),
  sendCardAction: (channelId: string, messageId: string, actionId: string) =>
    http<{ ok: true }>(`/channels/${channelId}/messages/${messageId}/actions`, { method: "POST", body: { actionId } }),
  askMusic: (query: string) => http<{ ok: true }>("/music/ask", { method: "POST", body: { query } }),
  sendStageAction: (channelId: string, actionId: string) => http<{ ok: true }>(`/voice/${channelId}/stage/actions`, { method: "POST", body: { actionId } }),
  attachmentUrl: (url: string) => (/^(https?:|blob:|data:)/.test(url) ? url : `${getState().serverUrl}${url}`),
  uploadAttachment: (file: File, onProgress?: (ratio: number) => void, signal?: AbortSignal) =>
    new Promise<Attachment>((resolve, reject) => {
      const { serverUrl, token } = getState();
      const request = new XMLHttpRequest();
      const body = new FormData();
      body.append("file", file, file.name);
      request.open("POST", `${serverUrl}/uploads`);
      if (token) request.setRequestHeader("authorization", `Bearer ${token}`);
      request.upload.onprogress = (event) => {
        if (event.lengthComputable) onProgress?.(event.loaded / event.total);
      };
      request.onload = () => {
        let payload: unknown = null;
        try {
          payload = JSON.parse(request.responseText);
        } catch {
          payload = null;
        }
        if (request.status >= 200 && request.status < 300) {
          onProgress?.(1);
          resolve(payload as Attachment);
          return;
        }
        const message = (payload as { error?: string } | null)?.error ?? request.statusText;
        reject(new ApiError(request.status, message || "Não consegui enviar o arquivo."));
      };
      request.onerror = () => reject(new ApiError(0, "Não consegui falar com o servidor."));
      request.onabort = () => reject(new UploadAborted());
      signal?.addEventListener("abort", () => request.abort(), { once: true });
      if (signal?.aborted) request.abort();
      else request.send(body);
    }),
  editMessage: (channelId: string, messageId: string, content: string) => http<Message>(`/channels/${channelId}/messages/${messageId}`, { method: "PATCH", body: { content } }),
  deleteMessage: (channelId: string, messageId: string) => http<{ ok: true }>(`/channels/${channelId}/messages/${messageId}`, { method: "DELETE" }),
  react: (channelId: string, messageId: string, emoji: string) => http<Message>(`/channels/${channelId}/messages/${messageId}/reactions/${encodeURIComponent(emoji)}`, { method: "PUT" }),
  unreact: (channelId: string, messageId: string, emoji: string) => http<Message>(`/channels/${channelId}/messages/${messageId}/reactions/${encodeURIComponent(emoji)}`, { method: "DELETE" }),
  createChannel: (name: string) => http<Channel>("/channels", { method: "POST", body: { name, kind: "text" } }),
  deleteChannel: (id: string) => http<{ ok: true }>(`/channels/${id}`, { method: "DELETE" }),
  voiceToken: (channelId: string) => http<{ url: string; token: string }>(`/voice/${channelId}/token`),
  openBubble: (userIds: string[], locked = false) => http<Channel>("/bubbles", { method: "POST", body: { userIds, locked } }),
  inviteToBubble: (bubbleId: string, userIds: string[]) => http<{ ok: true }>(`/bubbles/${bubbleId}/invites`, { method: "POST", body: { userIds } }),
  declineBubble: (bubbleId: string) => http<{ ok: true }>(`/bubbles/${bubbleId}/decline`, { method: "POST" }),
  lockBubble: (bubbleId: string, locked: boolean) => http<Channel>(`/bubbles/${bubbleId}`, { method: "PATCH", body: { locked } }),
  knockBubble: (bubbleId: string) => http<{ open: boolean }>(`/bubbles/${bubbleId}/knock`, { method: "POST" }),
  admitToBubble: (bubbleId: string, userId: string) => http<{ ok: true }>(`/bubbles/${bubbleId}/admit`, { method: "POST", body: { userId } }),
  pokeVoice: (channelId: string, userId: string) => http<{ ok: true }>(`/voice/${channelId}/poke`, { method: "POST", body: { userId } }),
  setWellness: (channelId: string, kind: WellnessKind, change: { enabled?: boolean; minutes?: number }) => http<WellnessRoom>(`/voice/${channelId}/wellness/${kind}`, { method: "PUT", body: change }),
  sounds: () => http<Sound[]>("/sounds"),
  soundFileUrl: (id: string) => `${getState().serverUrl}/sounds/${id}/file`,
  uploadSound: async (input: { file: File; name: string; emoji: string; volume: number; durationMs: number }) => {
    const { serverUrl, token } = getState();
    const body = new FormData();
    body.append("name", input.name);
    body.append("emoji", input.emoji);
    body.append("volume", String(input.volume));
    body.append("durationMs", String(input.durationMs));
    body.append("file", input.file, input.file.name);
    const response = await fetch(`${serverUrl}/sounds`, { method: "POST", headers: token ? { authorization: `Bearer ${token}` } : {}, body });
    if (!response.ok) {
      const error = await response.json().catch(() => ({ error: response.statusText }));
      throw new ApiError(response.status, error.error ?? response.statusText);
    }
    return response.json() as Promise<Sound>;
  },
  storeGames: () => http<{ games: StoreGame[] }>("/store-games"),
  saveStoreGame: (id: string | null, game: StoreGameFields) => http<{ game: StoreGame }>(id ? `/store-games/${id}` : "/store-games", { method: id ? "PATCH" : "POST", body: game }),
  reviewStoreGame: ({ id, url }: StoreGame, approve: boolean, note = "") => http<{ game: StoreGame }>(`/store-games/${id}/review`, { method: "POST", body: { approve, url, note } }),
  deleteStoreGame: (id: string) => http<{ ok: true }>(`/store-games/${id}`, { method: "DELETE" }),
  storeGameGuide: async () => {
    const response = await fetch(`${getState().serverUrl}${STORE_GAME_GUIDE_PATH}`);
    if (!response.ok) throw await failure(response);
    return response.text();
  },
  storeSession: (channelId: string) => http<{ session: StoreGameSession | null }>(`/voice/${channelId}/store-game`),
  openStoreGame: (channelId: string, gameId: string) => http<{ session: StoreGameSession }>(`/voice/${channelId}/store-game`, { method: "POST", body: { gameId } }),
  closeStoreGame: (channelId: string) => http<{ ok: true }>(`/voice/${channelId}/store-game`, { method: "DELETE" }),
  updateSound: (id: string, patch: { name?: string; emoji?: string; volume?: number }) => http<Sound>(`/sounds/${id}`, { method: "PATCH", body: patch }),
  deleteSound: (id: string) => http<{ ok: true }>(`/sounds/${id}`, { method: "DELETE" }),
  playSound: (id: string, channelId: string, entrance = false) => http<{ ok: true }>(`/sounds/${id}/play`, { method: "POST", body: { channelId, entrance } }),
  updateMe: (name: string) => http<User>("/me", { method: "PATCH", body: { name } }),
  uploadAvatar: async (file: File) => {
    const { serverUrl, token } = getState();
    const body = new FormData();
    body.append("file", file, file.name);
    const response = await fetch(`${serverUrl}/me/avatar`, { method: "POST", headers: token ? { authorization: `Bearer ${token}` } : {}, body });
    if (!response.ok) {
      const error = await response.json().catch(() => ({ error: response.statusText }));
      throw new ApiError(response.status, error.error ?? response.statusText);
    }
    return response.json() as Promise<User>;
  },
  removeAvatar: () => http<User>("/me/avatar", { method: "DELETE" }),
  entranceSound: () => http<{ sound: Sound | null }>("/me/entrance-sound"),
  uploadEntranceSound: async (input: { file: File; volume: number; durationMs: number }) => {
    const { serverUrl, token } = getState();
    const body = new FormData();
    body.append("volume", String(input.volume));
    body.append("durationMs", String(input.durationMs));
    body.append("file", input.file, input.file.name);
    const response = await fetch(`${serverUrl}/me/entrance-sound`, { method: "POST", headers: token ? { authorization: `Bearer ${token}` } : {}, body });
    if (!response.ok) {
      const error = await response.json().catch(() => ({ error: response.statusText }));
      throw new ApiError(response.status, error.error ?? response.statusText);
    }
    return response.json() as Promise<{ sound: Sound }>;
  },
  setEntranceSound: (soundId: string, volume: number) => http<{ sound: Sound }>("/me/entrance-sound", { method: "PUT", body: { soundId, volume } }),
  removeEntranceSound: () => http<{ sound: null }>("/me/entrance-sound", { method: "DELETE" }),
  logout: () => http<{ ok: true }>("/auth/logout", { method: "POST" }),
};

const onePerUser = (participants: VoiceParticipant[]) => [...new Map(participants.map((p) => [p.userId, p])).values()];

type Stages = Record<string, VoiceStage>;
const withStage = (stages: Stages, { channelId, stage }: StageEvent): Stages => {
  const { [channelId]: _previous, ...others } = stages;
  return stage ? { ...others, [channelId]: stage } : others;
};

let socket: WebSocket | null = null;
let reconnectTimer: ReturnType<typeof setTimeout> | null = null;
let closedByUs = false;

const dictationListeners = new Set<(listening: boolean) => void>();

export const onDictationEvent = (listener: (listening: boolean) => void) => {
  dictationListeners.add(listener);
  return () => dictationListeners.delete(listener);
};

type StoreGameEvent = Extract<ServerEvent, { type: "storeGame" | "storeGames" }>;
const storeListeners = new Set<(event: StoreGameEvent) => void>();

export const onStoreGameEvent = (listener: (event: StoreGameEvent) => void) => {
  storeListeners.add(listener);
};

type BubbleEvent = Extract<ServerEvent, { type: "bubbleInvites" | "bubbleDeclined" | "bubbleAdmitted" | "bubbleKnock" }>;
const bubbleListeners = new Set<(event: BubbleEvent) => void>();

export const onBubbleEvent = (listener: (event: BubbleEvent) => void) => {
  bubbleListeners.add(listener);
  return () => {
    bubbleListeners.delete(listener);
  };
};

const handleEvent = (event: ServerEvent) => {
  switch (event.type) {
    case "ready": {
      const users = Object.fromEntries(event.users.map((u) => [u.id, u]));
      const awayRoom = event.awayRoom ?? DEFAULT_AWAY_ROOM;
      setState((prev) => {
        const saved = storage.load().channel;
        const newsOn = hasExtension(event.extensions ?? null, "news");
        const stored = saved && saved === event.newsChannelId ? NEWS_VIEW : saved;
        const firstText = event.channels.find((c) => c.kind === "text" && c.id !== event.newsChannelId)?.id ?? null;
        const landing = homeRoomOf(event.channels, awayRoom)?.id ?? firstText;
        const active = prev.activeChannelId ?? ((stored === NEWS_VIEW && newsOn) || event.channels.some((c) => c.id === stored) ? stored : landing);
        const stages = (event.stages ?? []).reduce<Stages>((acc, item) => withStage(acc, item), {});
        return { phase: "ready", me: event.me, users, channels: event.channels, online: event.online, voice: onePerUser(event.voice), stages, activeChannelId: active, wsConnected: true, newsChannelId: event.newsChannelId ?? prev.newsChannelId, extensions: event.extensions ?? null, newsTopics: event.newsTopics ?? [], wellnessSounds: event.wellnessSounds ?? NO_WELLNESS_SOUNDS, awayRoom, latest: Object.fromEntries((event.latest ?? []).map((message) => [message.channelId, message])) };
      });
      storage.saveMe(event.me);
      void loadEntranceSound();
      if (hasExtension(event.extensions ?? null, "news")) void loadNews();
      break;
    }
    case "message":
      setState((prev) => {
        const { channelId } = event.message;
        const existing = prev.messages[channelId];
        if (existing?.some((m) => m.id === event.message.id)) return {};
        const arrivedElsewhere = event.message.author.id !== prev.me?.id && !isChannelInSight(prev, channelId);
        const unread = arrivedElsewhere ? { ...prev.unread, [channelId]: (prev.unread[channelId] ?? 0) + 1 } : prev.unread;
        const mentioned = prev.me && event.message.author.id !== prev.me.id ? mentionsUser(event.message.content, prev.me.id) : false;
        if (mentioned) queueMicrotask(() => notifyMention(event.message));
        const mentions = mentioned && arrivedElsewhere ? { ...prev.mentions, [channelId]: (prev.mentions[channelId] ?? 0) + 1 } : prev.mentions;
        const unreadSince = arrivedElsewhere && !prev.unreadSince[channelId] ? { ...prev.unreadSince, [channelId]: event.message.id } : prev.unreadSince;
        const latest = { ...prev.latest, [channelId]: event.message };
        if (!existing) return { unread, mentions, unreadSince, latest };
        return { messages: { ...prev.messages, [channelId]: [...existing, event.message] }, unread, mentions, unreadSince, latest };
      });
      break;
    case "messageUpdated":
      setState((prev) => (prev.latest[event.message.channelId]?.id === event.message.id ? { latest: { ...prev.latest, [event.message.channelId]: event.message } } : {}));
      setState((prev) => {
        const list = prev.messages[event.message.channelId];
        if (!list) return {};
        return { messages: { ...prev.messages, [event.message.channelId]: list.map((m) => (m.id === event.message.id ? event.message : m.replyTo?.id === event.message.id ? { ...m, replyTo: { id: event.message.id, author: event.message.author, content: event.message.content } } : m)) } };
      });
      break;
    case "messageDeleted":
      setState((prev) => {
        if (prev.latest[event.channelId]?.id !== event.messageId) return {};
        const { [event.channelId]: _gone, ...latest } = prev.latest;
        const before = prev.messages[event.channelId]?.filter((m) => m.id !== event.messageId).at(-1);
        return { latest: before ? { ...latest, [event.channelId]: before } : latest };
      });
      setState((prev) => {
        const list = prev.messages[event.channelId];
        if (!list) return {};
        return { messages: { ...prev.messages, [event.channelId]: list.filter((m) => m.id !== event.messageId).map((m) => (m.replyTo?.id === event.messageId ? { ...m, replyTo: null } : m)) } };
      });
      break;
    case "presence":
      setState((prev) => ({ online: event.online ? [...new Set([...prev.online, event.userId])] : prev.online.filter((id) => id !== event.userId) }));
      break;
    case "newsEdition":
      applyNewsEdition(event.edition);
      break;
    case "newsSeen":
      applyNewsSeen(event.ids);
      break;
    case "user":
      setState((prev) => ({ users: { ...prev.users, [event.user.id]: event.user }, me: prev.me?.id === event.user.id ? event.user : prev.me }));
      if (getState().me?.id === event.user.id) storage.saveMe(event.user);
      break;
    case "channel":
      setState((prev) => ({ channels: [...prev.channels.filter((c) => c.id !== event.channel.id), event.channel].sort((a, b) => a.kind.localeCompare(b.kind) || a.position - b.position) }));
      break;
    case "channelDeleted":
      setState((prev) => ({ channels: prev.channels.filter((c) => c.id !== event.channelId), activeChannelId: prev.activeChannelId === event.channelId ? prev.channels.find((c) => c.kind === "text" && c.id !== event.channelId)?.id ?? null : prev.activeChannelId }));
      break;
    case "voice":
      setState({ voice: onePerUser(event.participants) });
      break;
    case "stage":
      setState((prev) => ({ stages: withStage(prev.stages, event) }));
      break;
    case "musicNotice":
      showNotice({ tone: event.tone, text: event.text });
      break;
    case "voiceMoved":
      setState({ voiceMove: { userId: event.userId, channelId: event.channelId, fromChannelId: event.fromChannelId, byUserId: event.byUserId, reason: event.reason, at: Date.now() } });
      break;
    case "dictation":
      for (const listener of dictationListeners) listener(event.listening);
      break;
    case "bubbleInvites":
    case "bubbleDeclined":
    case "bubbleAdmitted":
    case "bubbleKnock":
      for (const listener of bubbleListeners) listener(event);
      break;
    case "poke":
      setState({ poke: { channelId: event.channelId, byUserId: event.byUserId, at: Date.now() } });
      break;
    case "scheduledSound":
      setState({ scheduledSound: { soundId: event.soundId, at: Date.now() } });
      break;
    case "wellnessReminder":
      setState({ wellness: { kind: event.kind, channelId: event.channelId, byUserId: event.byUserId, sound: event.sound, at: Date.now() } });
      break;
    case "wellness": {
      const receivedAt = Date.now();
      setState((prev) => ({
        wellnessRooms: { ...prev.wellnessRooms, [event.channelId]: wellnessRoomFromServer(event.settings, receivedAt) },
        ...(event.change ? { wellnessChange: { ...event.change, channelId: event.channelId, at: receivedAt } } : {}),
      }));
      break;
    }
    case "typing":
      setState((prev) => ({ typing: { ...prev.typing, [event.channelId]: { ...(prev.typing[event.channelId] ?? {}), [event.userId]: Date.now() } } }));
      break;
    case "sound":
      setState((prev) => ({ sounds: [...prev.sounds.filter((s) => s.id !== event.sound.id), event.sound].sort((a, b) => a.name.localeCompare(b.name, "pt-BR", { sensitivity: "base" })) }));
      break;
    case "soundDeleted":
      setState((prev) => ({ sounds: prev.sounds.filter((s) => s.id !== event.soundId) }));
      break;
    case "storeGame":
    case "storeGames":
      for (const listener of storeListeners) listener(event);
      break;
    case "soundPlayed":
      setState({ lastPlayed: { soundId: event.soundId, userId: event.userId, channelId: event.channelId, at: Date.now(), entrance: event.entrance, emoji: event.emoji } });
      break;
  }
};

export const connectSocket = () => {
  const { serverUrl, token } = getState();
  if (!token) return;
  if (socket && (socket.readyState === WebSocket.CONNECTING || socket.readyState === WebSocket.OPEN)) return;
  if (reconnectTimer) {
    clearTimeout(reconnectTimer);
    reconnectTimer = null;
  }
  closedByUs = false;
  const wsUrl = serverUrl.replace(/^http/, "ws") + `/ws?token=${encodeURIComponent(token)}`;
  const current = new WebSocket(wsUrl);
  socket = current;
  current.onmessage = (raw) => handleEvent(JSON.parse(raw.data) as ServerEvent);
  current.onclose = (event) => {
    if (socket !== current) return;
    socket = null;
    setState({ wsConnected: false });
    if (closedByUs) return;
    if (event.code === 4001) {
      logout();
      return;
    }
    reconnectTimer = setTimeout(connectSocket, 2000);
  };
};

export const disconnectSocket = () => {
  closedByUs = true;
  if (reconnectTimer) clearTimeout(reconnectTimer);
  reconnectTimer = null;
  socket?.close();
  socket = null;
};

export const sendEvent = (event: ClientEvent) => {
  if (socket?.readyState === WebSocket.OPEN) socket.send(JSON.stringify(event));
};

let loginRetry: ReturnType<typeof setTimeout> | null = null;

const stopLoginRetry = () => {
  if (loginRetry) clearTimeout(loginRetry);
  loginRetry = null;
};

export const login = async (token: string, attempt = 0) => {
  stopLoginRetry();
  setState({ token, phase: "connecting", ...(attempt === 0 ? { loginError: null } : {}) });
  const isCurrent = () => getState().token === token;
  try {
    await api.me();
  } catch (error) {
    if (!isCurrent()) return;
    if (error instanceof ApiError && error.status === 401) {
      storage.saveToken(null);
      setState({ token: null, phase: "login", loginError: "Código inválido ou expirado." });
      return;
    }
    setState({ loginError: "Não alcancei o servidor. Tentando de novo…" });
    loginRetry = setTimeout(() => void login(token, attempt + 1), Math.min(15_000, 2_000 * 2 ** attempt));
    return;
  }
  if (!isCurrent()) return;
  setState({ loginError: null });
  storage.saveToken(token);
  void window.parrot.setUpdateSession({ serverUrl: getState().serverUrl, token });
  connectSocket();
};

export const giveUpLogin = () => {
  stopLoginRetry();
  setState({ token: null, phase: "login", loginError: null });
};

export const logout = async () => {
  disconnectSocket();
  await api.logout().catch(() => undefined);
  storage.saveToken(null);
  void window.parrot.setUpdateSession(null);
  setState({ token: null, phase: "login", me: null, messages: {}, stages: {}, activeChannelId: null, unread: {}, mentions: {}, unreadSince: {}, voiceChatOpen: false, news: { editions: [], seen: {}, loaded: false, loading: false, hasMore: false, error: null, stories: null } });
};

const isChannelInSight = (state: ReturnType<typeof getState>, channelId: string) => {
  if (state.activeChannelId !== channelId) return false;
  return state.channels.find((c) => c.id === channelId)?.kind === "voice" ? state.voiceChatOpen : true;
};

export const markChannelSeen = (channelId: string) =>
  setState((prev) => (prev.unread[channelId] || prev.mentions[channelId] ? { unread: { ...prev.unread, [channelId]: 0 }, mentions: { ...prev.mentions, [channelId]: 0 } } : {}));

export const openChannel = async (channelId: string) => {
  setState((prev) => {
    const unreadSince = { ...prev.unreadSince };
    if (prev.activeChannelId && prev.activeChannelId !== channelId) delete unreadSince[prev.activeChannelId];
    const seen = prev.channels.find((c) => c.id === channelId)?.kind !== "voice" || prev.voiceChatOpen;
    return { activeChannelId: channelId, unread: seen ? { ...prev.unread, [channelId]: 0 } : prev.unread, mentions: seen ? { ...prev.mentions, [channelId]: 0 } : prev.mentions, unreadSince };
  });
  const opened = getState().channels.find((channel) => channel.id === channelId);
  storage.saveChannel(channelId, opened?.kind === "text" ? opened.name : null);
  if (getState().messages[channelId]) return;
  const history = await api.messages(channelId);
  setState((prev) => ({ messages: { ...prev.messages, [channelId]: history } }));
};

export const parseDeepLinkToken = (url: string): string | null => {
  try {
    const parsed = new URL(url);
    if (parsed.hostname !== "auth" && parsed.pathname !== "//auth") return null;
    return parsed.searchParams.get("token");
  } catch {
    return null;
  }
};

export const loadEntranceSound = async () => {
  const { sound } = await api.entranceSound().catch(() => ({ sound: null }));
  setState({ entranceSound: sound });
  return sound;
};

export const loadSounds = async () => {
  const sounds = await api.sounds();
  setState({ sounds, soundsLoaded: true });
  return sounds;
};
