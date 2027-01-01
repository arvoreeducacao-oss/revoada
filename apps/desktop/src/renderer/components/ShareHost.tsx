import { useEffect, useMemo } from "react";
import { isBubble, type Channel } from "@parrot/shared";
import { roomTitle } from "../lib/bubbles";
import { openTalk } from "../lib/channel-link";
import { createRecentsTeller, recentTalks, type ShareTalk } from "../lib/share-talks";
import { sharedContent, useSharedContent } from "../lib/shared-content";
import { useAppState } from "../lib/store";
import { useScene } from "../room/model";
import { AnimatePresence } from "./Motion";
import { SharePicker } from "./SharePicker";

const tellRecents = createRecentsTeller(window as Parameters<typeof createRecentsTeller>[0]);

const useTalks = (): ShareTalk[] => {
  const { channels, newsChannelId, awayRoom } = useAppState();
  const { room, inBubble } = useScene();
  return useMemo(() => {
    const nameOf = (channel: Channel) => {
      if (channel.kind === "text") return channel.name;
      if (!inBubble) return "Sala";
      return isBubble(channel) ? "Bolha" : roomTitle(channel, awayRoom);
    };
    const written = channels.filter((channel) => channel.kind === "text" && channel.id !== newsChannelId);
    return [...(room ? [room] : []), ...written].map((channel) => ({ channel, name: nameOf(channel) }));
  }, [channels, newsChannelId, awayRoom, room, inBubble]);
};

export const ShareHost = () => {
  const { messages } = useAppState();
  const { content, channelId } = useSharedContent();
  const talks = useTalks();
  const shared = content !== null;
  const arrived = shared && content !== "arriving";

  useEffect(() => tellRecents(recentTalks(talks, messages)), [talks, messages]);

  useEffect(() => {
    if (!shared || !channelId) return;
    const talk = talks.find(({ channel }) => channel.id === channelId);
    if (talk) openTalk(talk.channel);
    else sharedContent.askWhere();
  }, [shared, arrived, channelId]);

  return <AnimatePresence>{shared && !channelId && <SharePicker key="share" talks={talks} arriving={!arrived} />}</AnimatePresence>;
};

export const forgetRecents = () => tellRecents([]);
