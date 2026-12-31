import { isAwayRoom, type AwayRoom } from "./away.js";
import type { Channel } from "./index.js";

export const BUBBLE_EMPTY_MS = 30_000;
export const BUBBLE_GUESTS_MAX = 30;
export const BUBBLES_PER_PERSON = 3;
export const BUBBLE_KNOCK_COOLDOWN_MS = 10_000;
export const BUBBLE_POSITION = 10_000;

export interface BubbleInfo {
  hostChannelId: string;
  createdBy: string;
  locked: boolean;
}

export interface BubbleInvite {
  bubbleId: string;
  userId: string;
  byUserId: string;
  createdAt: number;
}

export const isBubble = (channel: Pick<Channel, "bubble">): channel is Channel & { bubble: BubbleInfo } => Boolean(channel.bubble);

export const canOpenBubble = (channels: Channel[], userId: string) => channels.filter((channel) => channel.bubble?.createdBy === userId).length < BUBBLES_PER_PERSON;

export const homeRoomOf = (channels: Channel[], awayRoom: AwayRoom): Channel | null =>
  channels
    .filter((channel) => channel.kind === "voice" && !isBubble(channel) && !isAwayRoom(channel, awayRoom))
    .sort((a, b) => a.position - b.position || a.name.localeCompare(b.name))[0] ?? null;

export const bubbleName = (creatorName: string) => `Bolha de ${creatorName.trim().split(/\s+/)[0] ?? ""}`.trim();

export const canEnterBubble = (bubble: Pick<BubbleInfo, "locked">, userId: string, who: { inside: ReadonlySet<string>; admitted: ReadonlySet<string>; invited: ReadonlySet<string> }) =>
  !bubble.locked || who.inside.has(userId) || who.admitted.has(userId) || who.invited.has(userId);

export const cleanGuests = (value: unknown, byUserId: string, exists: (userId: string) => boolean): string[] => {
  if (!Array.isArray(value)) return [];
  const ids = value.filter((id): id is string => typeof id === "string" && id !== byUserId && exists(id));
  return [...new Set(ids)].slice(0, BUBBLE_GUESTS_MAX);
};

export const listNames = (names: string[]) => (names.length < 2 ? names[0] ?? "" : `${names.slice(0, -1).join(", ")} e ${names.at(-1)}`);
