import { HAND_AUTO_LOWER_SPEECH_MS, createSpeechTally, type VoiceParticipant } from "@parrot/shared";
import { getState } from "./store";
import { getVoiceState, subscribeVoice, voice } from "./voice";
import { showNotice } from "./rooms";
import { playSound } from "./sounds";

let known: { channelId: string | null; raisedAt: Map<string, number> } = { channelId: null, raisedAt: new Map() };

const joinNames = (names: string[]) => (names.length === 1 ? names[0] : `${names.slice(0, -1).join(", ")} e ${names[names.length - 1]}`);

export const feelRaisedHands = (participants: VoiceParticipant[]) => {
  const { me, users } = getState();
  const channelId = getVoiceState().channelId;
  const raisedAt = new Map(participants.filter((p) => p.channelId === channelId && p.handRaisedAt !== null).map((p) => [p.userId, p.handRaisedAt as number]));
  const sameRoom = channelId !== null && channelId === known.channelId;
  const fresh = sameRoom ? [...raisedAt].filter(([userId, at]) => userId !== me?.id && known.raisedAt.get(userId) !== at).map(([userId]) => userId) : [];
  known = { channelId, raisedAt };
  if (fresh.length === 0) return;
  playSound("hand");
  const names = fresh.map((userId) => users[userId]?.name ?? "Alguém");
  showNotice({ tone: "info", text: `${joinNames(names)} ${fresh.length === 1 ? "levantou" : "levantaram"} a mão.` });
};

const speech = createSpeechTally(HAND_AUTO_LOWER_SPEECH_MS);

export const startHandAutoLower = () =>
  subscribeVoice(() => {
    const { handRaised, micEnabled, tiles } = getVoiceState();
    if (!handRaised) {
      speech.reset();
      return;
    }
    const speaking = micEnabled && tiles.some((tile) => tile.isLocal && tile.speaking);
    if (!speech.reached(speaking, Date.now())) return;
    speech.reset();
    queueMicrotask(() => {
      voice.setHandRaised(false);
      showNotice({ tone: "info", text: "Sua mão abaixou sozinha porque você falou." });
    });
  });
