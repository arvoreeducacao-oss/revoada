import type { VoiceParticipant } from "./index.js";

export const HAND_AUTO_LOWER_SPEECH_MS = 3_000;

export const raisedHandsIn = (participants: VoiceParticipant[], channelId: string) =>
  participants
    .filter((participant) => participant.channelId === channelId && participant.handRaisedAt !== null)
    .sort((a, b) => (a.handRaisedAt ?? 0) - (b.handRaisedAt ?? 0) || a.userId.localeCompare(b.userId))
    .map((participant) => participant.userId);

export const handQueuePosition = (raisedHands: string[], userId: string) => {
  const index = raisedHands.indexOf(userId);
  return index === -1 ? null : index + 1;
};

export const handRaisedAtAfter = (previous: Pick<VoiceParticipant, "channelId" | "handRaisedAt"> | undefined, channelId: string, raised: boolean, now: number) => {
  if (!raised) return null;
  if (previous?.channelId === channelId && previous.handRaisedAt !== null) return previous.handRaisedAt;
  return now;
};

export const createSpeechTally = (thresholdMs: number) => {
  let spokenMs = 0;
  let speakingSince: number | null = null;
  return {
    reset() {
      spokenMs = 0;
      speakingSince = null;
    },
    reached(speaking: boolean, now: number) {
      if (speaking && speakingSince === null) speakingSince = now;
      if (!speaking && speakingSince !== null) {
        spokenMs += now - speakingSince;
        speakingSince = null;
      }
      return spokenMs + (speakingSince === null ? 0 : now - speakingSince) >= thresholdMs;
    },
  };
};
