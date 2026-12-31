import { channelIdFromHash } from "@parrot/shared";
import { markChannelSeen, openChannel } from "./api";
import { getState, setState } from "./store";

const takeFromAddress = () => {
  const channelId = channelIdFromHash(window.location.hash);
  if (channelId) window.history.replaceState(null, "", window.location.pathname + window.location.search);
  return channelId;
};

let pending = takeFromAddress();

export const openLinkedChannel = () => {
  const { phase, channels } = getState();
  if (!pending || phase !== "ready") return;
  const channel = channels.find((c) => c.id === pending);
  pending = null;
  if (!channel) return;
  openChannel(channel.id).catch(() => undefined);
  if (channel.kind !== "voice") return;
  markChannelSeen(channel.id);
  setState({ voiceChatOpen: true });
};

export const watchChannelLinks = () => {
  const follow = () => {
    pending = takeFromAddress() ?? pending;
    openLinkedChannel();
  };
  window.addEventListener("hashchange", follow);
  return () => window.removeEventListener("hashchange", follow);
};
