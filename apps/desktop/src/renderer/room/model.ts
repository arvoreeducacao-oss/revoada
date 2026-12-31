import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { MUSIC_ID, handQueuePosition, homeRoomOf, isAwayRoom, isBubble, isDoNotDisturb, listNames, raisedHandsIn, type AwayRoom, type Channel, type User, type VoiceParticipant, type VoiceStage } from "@parrot/shared";
import { firstName, roomTitle } from "../lib/bubbles";
import { useAppState, type AppState } from "../lib/store";
import { useVoiceState, type VoiceState, type VoiceTile } from "../lib/voice";

const LEAD_AFTER_MS = 900;
const PHONE_QUERY = "(max-width: 767px), (max-height: 500px) and (pointer: coarse)";

export interface Seat {
  userId: string;
  name: string;
  user: User | undefined;
  isMe: boolean;
  tile: VoiceTile | null;
  speaking: boolean;
  muted: boolean;
  deafened: boolean;
  silenced: boolean;
  camera: boolean;
  screen: boolean;
  hand: number | null;
}

export interface SideRoom {
  channel: Channel;
  seats: Seat[];
  title: string;
  away: boolean;
  locked: boolean;
}

export interface Scene {
  ready: boolean;
  home: Channel | null;
  room: Channel | null;
  here: boolean;
  inBubble: boolean;
  seats: Seat[];
  sides: SideRoom[];
  total: number;
  bubbles: number;
}

const seatsOf = (channelId: string, app: AppState, voiceState: VoiceState): Seat[] => {
  const here = voiceState.channelId === channelId;
  const tiles = here ? new Map(voiceState.tiles.map((tile) => [tile.identity, tile])) : new Map<string, VoiceTile>();
  const participants = app.voice.filter((participant) => participant.channelId === channelId);
  const known = new Map<string, VoiceParticipant | null>(participants.map((participant) => [participant.userId, participant]));
  for (const identity of tiles.keys()) if (identity && !known.has(identity)) known.set(identity, null);
  const hands = raisedHandsIn(app.voice, channelId);
  return [...known]
    .filter(([userId]) => userId !== MUSIC_ID && !app.users[userId]?.isBot)
    .map(([userId, participant]) => {
      const user = app.users[userId];
      const tile = tiles.get(userId) ?? null;
      return {
        userId,
        name: firstName(user?.name ?? tile?.name),
        user,
        isMe: userId === app.me?.id,
        tile,
        speaking: tile?.speaking ?? false,
        muted: tile ? !tile.micEnabled : participant?.muted ?? false,
        deafened: participant?.deafened ?? false,
        silenced: voiceState.locallyMuted[userId] ?? false,
        camera: participant?.camera ?? Boolean(tile?.cameraTrack),
        screen: participant?.screen ?? Boolean(tile?.screenTrack),
        hand: handQueuePosition(hands, userId),
      };
    });
};

const sideTitle = (channel: Channel, seats: Seat[], awayRoom: AwayRoom) => (isBubble(channel) ? listNames(seats.map((seat) => (seat.isMe ? "Você" : seat.name))) || roomTitle(channel, awayRoom) : roomTitle(channel, awayRoom));

export const sceneOf = (app: AppState, voiceState: VoiceState): Scene => {
  const home = homeRoomOf(app.channels, app.awayRoom);
  const mine = app.channels.find((channel) => channel.id === voiceState.channelId) ?? null;
  const room = mine ?? home;
  const sides = app.channels
    .filter((channel) => channel.kind === "voice" && channel.id !== room?.id)
    .map((channel) => ({ channel, seats: seatsOf(channel.id, app, voiceState) }))
    .filter(({ seats }) => seats.length > 0)
    .map(({ channel, seats }) => ({ channel, seats, title: sideTitle(channel, seats, app.awayRoom), away: isAwayRoom(channel, app.awayRoom), locked: channel.bubble?.locked ?? false }));
  const seats = room ? seatsOf(room.id, app, voiceState) : [];
  const occupied = [...(room ? [room] : []), ...sides.map((side) => side.channel)];
  return {
    ready: app.phase === "ready",
    home,
    room,
    here: mine !== null,
    inBubble: mine !== null && mine.id !== home?.id,
    seats,
    sides,
    total: seats.length + sides.reduce((sum, side) => sum + side.seats.length, 0),
    bubbles: occupied.filter((channel) => channel.id !== home?.id && !isAwayRoom(channel, app.awayRoom)).length,
  };
};

export const useScene = () => {
  const app = useAppState();
  const voiceState = useVoiceState();
  return useMemo(() => sceneOf(app, voiceState), [app, voiceState]);
};

export const useLeadSpeaker = (seats: Seat[]) => {
  const [lead, setLead] = useState<string | null>(null);
  const speaking = seats.find((seat) => seat.speaking && seat.userId !== lead)?.userId ?? null;
  const leadSpeaks = seats.some((seat) => seat.userId === lead && seat.speaking);
  useEffect(() => {
    if (!speaking || leadSpeaks) return;
    const timer = setTimeout(() => setLead(speaking), LEAD_AFTER_MS);
    return () => clearTimeout(timer);
  }, [speaking, leadSpeaks]);
  return seats.some((seat) => seat.userId === lead) ? lead : null;
};

export const useSize = <T extends HTMLElement>() => {
  const ref = useRef<T>(null);
  const [size, setSize] = useState({ width: 0, height: 0 });
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const measure = () => setSize({ width: el.clientWidth, height: el.clientHeight });
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);
  return [ref, size] as const;
};

export const usePhone = () => {
  const [phone, setPhone] = useState(() => window.matchMedia(PHONE_QUERY).matches);
  useEffect(() => {
    const media = window.matchMedia(PHONE_QUERY);
    const sync = () => setPhone(media.matches);
    media.addEventListener("change", sync);
    return () => media.removeEventListener("change", sync);
  }, []);
  return phone;
};

export const useCallStart = (channelId: string | null, connected: boolean) => {
  const [entry, setEntry] = useState<{ channelId: string; at: number } | null>(null);
  useEffect(() => {
    if (!channelId) setEntry(null);
    else if (connected) setEntry((before) => (before?.channelId === channelId ? before : { channelId, at: Date.now() }));
  }, [channelId, connected]);
  return entry?.channelId === channelId ? (entry?.at ?? null) : null;
};

export const useCallClock = (start: number | null) => {
  const [seconds, setSeconds] = useState(0);
  useEffect(() => {
    setSeconds(0);
    if (start === null) return;
    const count = () => setSeconds(Math.floor((Date.now() - start) / 1000));
    const timer = setInterval(count, 1000);
    return () => clearInterval(timer);
  }, [start]);
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  const rest = String(seconds % 60).padStart(2, "0");
  return hours > 0 ? `${hours}:${String(minutes).padStart(2, "0")}:${rest}` : `${minutes}:${rest}`;
};

export interface Music {
  channelId: string;
  stage: VoiceStage;
  audible: boolean;
}

export const useMusic = (scene: Scene): Music | null => {
  const { stages } = useAppState();
  for (const channel of [scene.here ? scene.room : null, scene.home]) {
    const stage = channel ? stages[channel.id] : undefined;
    if (channel && stage) return { channelId: channel.id, stage, audible: scene.here && scene.room?.id === channel.id };
  }
  return null;
};

export const useVisibleInvites = () => {
  const { bubbleInvites, channels, me } = useAppState();
  if (isDoNotDisturb(me)) return [];
  return bubbleInvites.filter((invite) => channels.some((channel) => channel.id === invite.bubbleId));
};
