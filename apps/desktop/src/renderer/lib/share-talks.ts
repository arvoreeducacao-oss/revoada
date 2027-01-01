import type { Channel, Message } from "@parrot/shared";

export interface ShareTalk {
  channel: Channel;
  name: string;
}

interface RecentTalk {
  id: string;
  title: string;
  at?: number;
}

interface PhoneAppHost {
  ReactNativeWebView?: { postMessage: (message: string) => void };
}

const RECENTS_MESSAGE = "tools-app-recents";

export const recentTalks = (talks: ShareTalk[], messages: Record<string, Pick<Message, "createdAt">[]>): RecentTalk[] =>
  talks
    .filter(({ channel }) => !channel.bubble)
    .map(({ channel, name }) => {
      const last = messages[channel.id]?.at(-1);
      return { id: channel.id, title: name, ...(last ? { at: Date.parse(last.createdAt) } : {}) };
    });

export const createRecentsTeller = (host: PhoneAppHost) => {
  let told = "";
  return (items: RecentTalk[]) => {
    const message = JSON.stringify({ type: RECENTS_MESSAGE, items });
    if (!host.ReactNativeWebView || message === told) return;
    told = message;
    host.ReactNativeWebView.postMessage(message);
  };
};
