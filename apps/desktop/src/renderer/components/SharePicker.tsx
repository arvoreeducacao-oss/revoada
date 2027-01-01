import { Hash, Headphones } from "@phosphor-icons/react";
import { isBubble, type Channel } from "@parrot/shared";
import { roomTitle } from "../lib/bubbles";
import { openTalk } from "../lib/channel-link";
import { sharedContent, useSharedContent } from "../lib/shared-content";
import { useAppState } from "../lib/store";
import { useScene } from "../room/model";
import { Backdrop, ModalBox } from "./Motion";

const ICON = { size: 20, weight: "bold" } as const;

export const SharePicker = () => {
  const { channels, newsChannelId, awayRoom } = useAppState();
  const { content } = useSharedContent();
  const arriving = content === "arriving";
  const { room, inBubble } = useScene();
  const talks = [...(room ? [room] : []), ...channels.filter((channel) => channel.kind === "text" && channel.id !== newsChannelId)];
  const nameOf = (channel: Channel) => {
    if (channel.kind === "text") return channel.name;
    if (!inBubble) return "Sala";
    return isBubble(channel) ? "Bolha" : roomTitle(channel, awayRoom);
  };
  const send = (channel: Channel) => {
    sharedContent.sendTo(channel.id);
    openTalk(channel);
  };
  return (
    <Backdrop onClick={sharedContent.clear}>
      <ModalBox className="modal modal-narrow share-picker" role="dialog" aria-modal aria-label="Mandar para qual conversa?" onClick={(event) => event.stopPropagation()} data-testid="share-picker">
        <header><h2>Mandar para qual conversa?</h2></header>
        <ul aria-busy={arriving}>
          {talks.map((channel) => (
            <li key={channel.id}>
              <button type="button" className="rv-row" disabled={arriving} onClick={() => send(channel)} data-testid={`share-to-${channel.id}`}>
                <span className="rv-row-icon" aria-hidden="true">{channel.kind === "voice" ? <Headphones {...ICON} /> : <Hash {...ICON} />}</span>
                <span className="rv-row-text"><strong>{nameOf(channel)}</strong></span>
              </button>
            </li>
          ))}
        </ul>
        <footer>
          <p role="status">{arriving ? "Recebendo…" : ""}</p>
          <button type="button" className="btn" onClick={sharedContent.clear}>Cancelar</button>
        </footer>
      </ModalBox>
    </Backdrop>
  );
};
