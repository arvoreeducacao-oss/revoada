import { awayMinutes, voiceOccupants, voiceRoomFullMessage, type Channel, type VoiceMoveReason, type VoiceParticipant } from "@parrot/shared";
import { api, openChannel } from "./api";
import { showNotice } from "./notice";
import { getState } from "./store";
import { getVoiceState, voice } from "./voice";

export { dismissNotice, showNotice } from "./notice";

export interface RoomOccupancy {
  occupied: number;
  limit: number | null;
  full: boolean;
  label: string;
}

export const roomOccupancy = (channel: Channel, participants: VoiceParticipant[], exceptUserId?: string | null): RoomOccupancy => {
  const occupants = voiceOccupants(participants, channel.id);
  const occupied = occupants.size;
  const limit = channel.userLimit;
  const others = exceptUserId && occupants.has(exceptUserId) ? occupied - 1 : occupied;
  const full = limit !== null && others >= limit;
  const label = limit === null ? `${occupied} ${occupied === 1 ? "pessoa" : "pessoas"}` : `${occupied} de ${limit} ${limit === 1 ? "pessoa" : "pessoas"}`;
  return { occupied, limit, full, label };
};

const joinRoom = async (channelId: string) => {
  const followView = getState().activeChannelId === getVoiceState().channelId;
  const joined = await voice.join(channelId);
  if (joined && followView) openChannel(channelId);
  return joined;
};

export const followVoiceMove = async (move: { userId: string; channelId: string; fromChannelId: string; byUserId: string; reason?: VoiceMoveReason }) => {
  const { channels, users, activeChannelId, me } = getState();
  if (move.userId !== me?.id) return;
  if (getVoiceState().channelId !== move.fromChannelId) return;
  const to = channels.find((c) => c.id === move.channelId);
  const from = channels.find((c) => c.id === move.fromChannelId);
  const followView = activeChannelId === move.fromChannelId;
  const joined = await voice.join(move.channelId);
  if (!joined) return;
  if (followView) openChannel(move.channelId);
  const by = users[move.byUserId]?.name ?? "Alguém";
  const destination = to?.name ?? "outra sala";
  showNotice({
    tone: "info",
    text: move.reason === "away" ? `Você ficou ${awayMinutes()} min sem microfone e sem som e foi para ${destination}.` : `${by} pediu, ${from?.name ?? "a sala"} votou e você foi para ${destination}.`,
    action: from ? { label: `Voltar para ${from.name}`, run: () => void joinRoom(from.id) } : undefined,
  });
};
