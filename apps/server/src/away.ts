import type { FastifyBaseLogger } from "fastify";
import { isAway, isAwayRoom } from "@parrot/shared";
import { channels, users } from "./db.js";
import { config } from "./config.js";
import { moveVoiceUser, onVoiceChange, reserveVoiceSlot, voiceChannelOf, voiceParticipants, voiceRoomOccupancy } from "./realtime.js";

interface AwayClock {
  channelId: string;
  timer: ReturnType<typeof setTimeout>;
}

const clocks = new Map<string, AwayClock>();

const awayRoom = () => channels.all().find((channel) => isAwayRoom(channel, config.awayRoom)) ?? null;

const stopClock = (userId: string) => {
  const clock = clocks.get(userId);
  if (!clock) return;
  clearTimeout(clock.timer);
  clocks.delete(userId);
};

export const startAwayMoves = (log: FastifyBaseLogger) => {
  const startClock = (userId: string, channelId: string) => {
    const timer = setTimeout(() => sendAway(userId, channelId), config.awayMoveMs);
    timer.unref();
    clocks.set(userId, { channelId, timer });
  };

  const sendAway = (userId: string, channelId: string) => {
    clocks.delete(userId);
    const room = awayRoom();
    if (!room || room.id === channelId || voiceChannelOf(userId) !== channelId) return;
    if (!voiceRoomOccupancy(room, userId).full) {
      reserveVoiceSlot(userId, room.id);
      moveVoiceUser(userId, room.id, userId, "away");
      log.info({ away: { userId, fromChannelId: channelId, toChannelId: room.id } }, "ausente movido para a sala de quem está fora");
    }
    startClock(userId, channelId);
  };

  const track = () => {
    const roomId = awayRoom()?.id ?? null;
    const awayNow = new Map<string, string>();
    for (const participant of voiceParticipants()) {
      if (!isAway(participant) || participant.channelId === roomId || users.byId(participant.userId)?.isBot) continue;
      awayNow.set(participant.userId, participant.channelId);
    }
    for (const [userId, clock] of clocks) if (awayNow.get(userId) !== clock.channelId) stopClock(userId);
    for (const [userId, channelId] of awayNow) if (!clocks.has(userId)) startClock(userId, channelId);
  };

  onVoiceChange(track);
};
