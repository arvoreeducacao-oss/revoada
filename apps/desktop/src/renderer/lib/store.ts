import { useSyncExternalStore } from "react";
import { DEFAULT_AWAY_ROOM, NO_WELLNESS_SOUNDS, WELLNESS_KINDS, type AwayRoom, type BubbleInvite, type Channel, type ExtensionId, type Message, type NewsEdition, type NewsTopic, type Sound, type User, type VoiceMoveReason, type VoiceParticipant, type VoiceStage, type WellnessKind, type WellnessRoom, type WellnessSounds } from "@parrot/shared";

export type Phase = "boot" | "login" | "connecting" | "ready";

export interface AppState {
  phase: Phase;
  serverUrl: string;
  token: string | null;
  loginError: string | null;
  me: User | null;
  users: Record<string, User>;
  channels: Channel[];
  online: string[];
  voice: VoiceParticipant[];
  stages: Record<string, VoiceStage>;
  messages: Record<string, Message[]>;
  activeChannelId: string | null;
  voiceChatOpen: boolean;
  typing: Record<string, Record<string, number>>;
  wsConnected: boolean;
  sounds: Sound[];
  soundsLoaded: boolean;
  lastPlayed: { soundId: string; userId: string; channelId: string; at: number; entrance?: boolean; emoji?: string } | null;
  entranceSound: Sound | null;
  voiceMove: { userId: string; channelId: string; fromChannelId: string; byUserId: string; reason?: VoiceMoveReason; at: number } | null;
  poke: { channelId: string; byUserId: string; at: number } | null;
  pokeSent: { userId: string; at: number } | null;
  scheduledSound: { soundId: string; at: number } | null;
  wellness: { kind: WellnessKind; channelId: string; byUserId: string; sound: string | null; at: number } | null;
  wellnessRooms: Record<string, WellnessRoomState>;
  wellnessSaving: string | null;
  wellnessChange: { kind: WellnessKind; channelId: string; byUserId: string; at: number } | null;
  notice: Notice | null;
  unread: Record<string, number>;
  mentions: Record<string, number>;
  unreadSince: Record<string, string>;
  newsChannelId: string | null;
  newsTopics: NewsTopic[];
  wellnessSounds: WellnessSounds;
  awayRoom: AwayRoom;
  extensions: ExtensionId[] | null;
  news: NewsState;
  latest: Record<string, Message>;
  bubbleInvites: BubbleInvite[];
  bubbleKnocks: BubbleKnock[];
  bubbleCalls: BubbleCall[];
}

export interface BubbleCall {
  bubbleId: string;
  userId: string;
}

export interface BubbleKnock {
  bubbleId: string;
  userId: string;
  at: number;
}

export interface NewsState {
  editions: NewsEdition[];
  seen: Record<string, true>;
  loaded: boolean;
  loading: boolean;
  hasMore: boolean;
  error: string | null;
  stories: { ids: string[]; index: number } | null;
}

export interface WellnessReminderState {
  enabled: boolean;
  minutes: number;
  options: number[];
  nextAt: number | null;
  updatedBy: string | null;
}

export type WellnessRoomState = Record<WellnessKind, WellnessReminderState>;

export const wellnessRoomFromServer = (settings: WellnessRoom, receivedAt: number) =>
  Object.fromEntries(
    WELLNESS_KINDS.map((kind) => {
      const { nextInMs, ...setting } = settings[kind];
      return [kind, { ...setting, nextAt: nextInMs === null ? null : receivedAt + nextInMs }];
    }),
  ) as WellnessRoomState;

export interface Notice {
  id: number;
  tone: "info" | "error";
  text: string;
  action?: { label: string; run: () => void };
  secondary?: { label: string; run: () => void };
}

const initial: AppState = {
  phase: "boot",
  serverUrl: "",
  token: null,
  loginError: null,
  me: null,
  users: {},
  channels: [],
  online: [],
  voice: [],
  stages: {},
  messages: {},
  activeChannelId: null,
  voiceChatOpen: false,
  typing: {},
  wsConnected: false,
  sounds: [],
  soundsLoaded: false,
  lastPlayed: null,
  entranceSound: null,
  voiceMove: null,
  poke: null,
  pokeSent: null,
  scheduledSound: null,
  wellness: null,
  wellnessRooms: {},
  wellnessSaving: null,
  wellnessChange: null,
  notice: null,
  unread: {},
  mentions: {},
  unreadSince: {},
  newsChannelId: null,
  newsTopics: [],
  wellnessSounds: NO_WELLNESS_SOUNDS,
  awayRoom: DEFAULT_AWAY_ROOM,
  extensions: null,
  news: { editions: [], seen: {}, loaded: false, loading: false, hasMore: false, error: null, stories: null },
  latest: {},
  bubbleInvites: [],
  bubbleKnocks: [],
  bubbleCalls: [],
};

let state = initial;
const listeners = new Set<() => void>();

export const getState = () => state;
export const setState = (patch: Partial<AppState> | ((prev: AppState) => Partial<AppState>)) => {
  const next = typeof patch === "function" ? patch(state) : patch;
  state = { ...state, ...next };
  for (const listener of listeners) listener();
};
export const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};
export const useAppState = () => useSyncExternalStore(subscribe, getState);
