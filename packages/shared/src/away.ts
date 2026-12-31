export const AWAY_MOVE_MS = 5 * 60_000;

export interface AwayRoom {
  name: string;
  label: string;
}

export const DEFAULT_AWAY_ROOM: AwayRoom = { name: "Sala de descanso", label: "Sala de descanso" };

export type VoiceMoveReason = "away";

const comparable = (name: string) => name.normalize("NFD").replace(/\p{M}/gu, "").trim().toLowerCase();

export const isAwayRoom = (channel: { name: string; kind: string }, awayRoom: AwayRoom) => channel.kind === "voice" && comparable(channel.name) === comparable(awayRoom.name);

export const isAway = (participant: { muted: boolean; deafened: boolean }) => participant.muted && participant.deafened;

export const awayMinutes = (ms = AWAY_MOVE_MS) => Math.max(1, Math.round(ms / 60_000));
