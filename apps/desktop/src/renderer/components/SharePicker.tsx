import { Hash, Headphones } from "@phosphor-icons/react";
import type { ShareTalk } from "../lib/share-talks";
import { sharedContent } from "../lib/shared-content";
import { Backdrop, ModalBox } from "./Motion";

const ICON = { size: 20, weight: "bold" } as const;

export const SharePicker = ({ talks, arriving }: { talks: ShareTalk[]; arriving: boolean }) => (
  <Backdrop onClick={sharedContent.clear}>
    <ModalBox className="modal modal-narrow share-picker" role="dialog" aria-modal aria-label="Mandar para qual conversa?" onClick={(event) => event.stopPropagation()} data-testid="share-picker">
      <header><h2>Mandar para qual conversa?</h2></header>
      <ul aria-busy={arriving}>
        {talks.map(({ channel, name }) => (
          <li key={channel.id}>
            <button type="button" className="rv-row" disabled={arriving} onClick={() => sharedContent.sendTo(channel.id)} data-testid={`share-to-${channel.id}`}>
              <span className="rv-row-icon" aria-hidden="true">{channel.kind === "voice" ? <Headphones {...ICON} /> : <Hash {...ICON} />}</span>
              <span className="rv-row-text"><strong>{name}</strong></span>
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
