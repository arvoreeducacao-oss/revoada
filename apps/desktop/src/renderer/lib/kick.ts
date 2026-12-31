import { getState } from "./store";
import { getVoiceState } from "./voice";
import { playSound } from "./sounds";

export type VoiceKick = { userId: string; channelId: string; fromChannelId: string; byUserId: string; at: number };

export const feelKick = (move: VoiceKick) => {
  const { me } = getState();
  const mine = getVoiceState().channelId;
  const watching = mine === move.fromChannelId || mine === move.channelId || move.byUserId === me?.id;
  if (watching) playSound("removed");
};
