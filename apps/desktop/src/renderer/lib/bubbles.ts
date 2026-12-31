import { homeRoomOf, isAwayRoom, isBubble, isDoNotDisturb, type AwayRoom, type BubbleInvite, type Channel } from "@parrot/shared";
import { api, onBubbleEvent, openChannel } from "./api";
import { showNotice } from "./rooms";
import { playSound } from "./sounds";
import { getState, setState, type AppState, type BubbleKnock } from "./store";
import { getVoiceState, voice } from "./voice";

const KNOCK_ANSWER_MS = 2 * 60_000;
const asked = new Map<string, number>();

export const firstName = (name: string | undefined) => name?.trim().split(/\s+/)[0] ?? "Alguém";

const nameOf = (userId: string) => firstName(getState().users[userId]?.name);
const channelById = (id: string | null) => getState().channels.find((channel) => channel.id === id) ?? null;
const complain = (error: unknown) => showNotice({ tone: "error", text: (error as Error).message });

export const homeRoom = () => homeRoomOf(getState().channels, getState().awayRoom);

export const watchesRoom = ({ activeChannelId, channels }: Pick<AppState, "activeChannelId" | "channels">) => {
  if (activeChannelId === null) return true;
  return channels.find((channel) => channel.id === activeChannelId)?.kind === "voice";
};

const keepChannel = (channel: Channel) =>
  setState((prev) => (prev.channels.some((known) => known.id === channel.id) ? {} : { channels: [...prev.channels, channel] }));

export const enterRoom = async (channelId: string) => {
  const { channelId: from, cameraEnabled } = getVoiceState();
  if (from === channelId) {
    void openChannel(channelId).catch(complain);
    return true;
  }
  const follows = watchesRoom(getState());
  const joined = await voice.join(channelId, { entrance: from === null });
  if (!joined) return false;
  if (cameraEnabled) void voice.toggleCamera();
  if (follows) await openChannel(channelId).catch(complain);
  return true;
};

export const enterBubble = async (channel: Channel) => {
  if (!isBubble(channel) || !channel.bubble.locked) return enterRoom(channel.id);
  try {
    const { open } = await api.knockBubble(channel.id);
    if (open) return enterRoom(channel.id);
    asked.set(channel.id, Date.now());
    showNotice({ tone: "info", text: "Pedi para entrar. Quem está na bolha responde." });
  } catch (error) {
    complain(error);
  }
  return false;
};

const noteCalls = (bubbleId: string, userIds: string[]) =>
  setState((prev) => {
    const open = new Set(prev.channels.map((channel) => channel.id));
    const kept = prev.bubbleCalls.filter((call) => open.has(call.bubbleId) && (call.bubbleId !== bubbleId || !userIds.includes(call.userId)));
    return { bubbleCalls: [...kept, ...userIds.map((userId) => ({ bubbleId, userId }))] };
  });

const dropCall = (bubbleId: string, userId: string) => setState((prev) => ({ bubbleCalls: prev.bubbleCalls.filter((call) => call.bubbleId !== bubbleId || call.userId !== userId) }));

export const openBubble = async (userIds: string[]) => {
  try {
    const bubble = await api.openBubble(userIds);
    keepChannel(bubble);
    noteCalls(bubble.id, userIds);
    await enterRoom(bubble.id);
  } catch (error) {
    complain(error);
  }
};

export const callToBubble = async (userIds: string[]) => {
  const here = channelById(getVoiceState().channelId);
  if (!here || !isBubble(here)) return openBubble(userIds);
  try {
    await api.inviteToBubble(here.id, userIds);
    noteCalls(here.id, userIds);
  } catch (error) {
    complain(error);
  }
};

export const backToRoom = async () => {
  const home = homeRoom();
  if (home) await enterRoom(home.id);
};

export const setBubbleLocked = async (bubbleId: string, locked: boolean) => {
  try {
    await api.lockBubble(bubbleId, locked);
  } catch (error) {
    complain(error);
  }
};

const dropInvite = (bubbleId: string) => setState((prev) => ({ bubbleInvites: prev.bubbleInvites.filter((invite) => invite.bubbleId !== bubbleId) }));

export const acceptInvite = async (invite: BubbleInvite) => {
  dropInvite(invite.bubbleId);
  await enterRoom(invite.bubbleId);
};

export const declineInvite = async (invite: BubbleInvite) => {
  dropInvite(invite.bubbleId);
  await api.declineBubble(invite.bubbleId).catch(complain);
};

export const dismissKnock = (knock: BubbleKnock) =>
  setState((prev) => ({ bubbleKnocks: prev.bubbleKnocks.filter((other) => other.bubbleId !== knock.bubbleId || other.userId !== knock.userId) }));

export const admitKnock = async (knock: BubbleKnock) => {
  dismissKnock(knock);
  await api.admitToBubble(knock.bubbleId, knock.userId).catch(complain);
};

const chime = (sound: "call" | "knock" | "admitted") => {
  if (!isDoNotDisturb(getState().me)) playSound(sound);
};

const feelAdmitted = (bubbleId: string, byUserId: string) => {
  const askedAt = asked.get(bubbleId);
  asked.delete(bubbleId);
  if (askedAt !== undefined && Date.now() - askedAt < KNOCK_ANSWER_MS) {
    void enterRoom(bubbleId);
    return;
  }
  chime("admitted");
  showNotice({ tone: "info", text: `${nameOf(byUserId)} deixou você entrar na bolha.`, action: { label: "Entrar", run: () => void enterRoom(bubbleId) } });
};

export const startBubbleWatch = () =>
  onBubbleEvent((event) => {
    switch (event.type) {
      case "bubbleInvites": {
        const known = new Set(getState().bubbleInvites.map((invite) => invite.bubbleId));
        setState({ bubbleInvites: event.invites });
        if (event.invites.some((invite) => !known.has(invite.bubbleId))) chime("call");
        break;
      }
      case "bubbleDeclined":
        dropCall(event.bubbleId, event.userId);
        showNotice({ tone: "info", text: `${nameOf(event.userId)} não pode agora.` });
        break;
      case "bubbleKnock": {
        const knock = { bubbleId: event.bubbleId, userId: event.userId, at: Date.now() };
        dismissKnock(knock);
        setState((prev) => ({ bubbleKnocks: [...prev.bubbleKnocks, knock] }));
        chime("knock");
        break;
      }
      case "bubbleAdmitted":
        feelAdmitted(event.bubbleId, event.byUserId);
        break;
    }
  });

export const roomTitle = (channel: Channel, awayRoom: AwayRoom) => (isAwayRoom(channel, awayRoom) ? awayRoom.label : channel.name);
