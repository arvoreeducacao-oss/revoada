import { isDoNotDisturb, type Message } from "@parrot/shared";
import { getState } from "./store";
import { openChannel } from "./api";
import { playSound } from "./sounds";
import { decodeMentions } from "./markup";

const quiet = () => {
  if (isDoNotDisturb(getState().me)) return true;
  try {
    return localStorage.getItem("parrot.notifyMentions") === "0";
  } catch {
    return false;
  }
};

export const notifyMention = (message: Message) => {
  if (quiet()) return;
  const { activeChannelId, channels } = getState();
  const looking = document.hasFocus() && activeChannelId === message.channelId;
  if (looking) return;
  playSound("mentioned");
  if (typeof Notification === "undefined" || Notification.permission === "denied") return;
  const show = () => {
    const channel = channels.find((c) => c.id === message.channelId);
    const body = decodeMentions(message.content) || (message.attachments.length > 0 ? "Enviou um anexo" : "");
    const note = new Notification(`${message.author.name}${channel ? ` em #${channel.name}` : ""}`, { body: body.slice(0, 200), icon: message.author.avatarUrl ?? undefined, tag: message.id, silent: true });
    note.onclick = () => {
      window.focus();
      void openChannel(message.channelId);
      note.close();
    };
  };
  if (Notification.permission === "granted") show();
  else void Notification.requestPermission().then((p) => p === "granted" && show());
};
