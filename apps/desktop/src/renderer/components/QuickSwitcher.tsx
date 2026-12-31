import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useAppState } from "../lib/store";
import { openChannel } from "../lib/api";
import { enterBubble } from "../lib/bubbles";
import { Backdrop, ModalBox } from "./Motion";

const normalize = (text: string) => text.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

export const QuickSwitcher = ({ onClose }: { onClose: () => void }) => {
  const { channels, activeChannelId, newsChannelId } = useAppState();
  const [query, setQuery] = useState("");
  const [index, setIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  useEffect(() => inputRef.current?.focus(), []);
  const results = useMemo(() => {
    const needle = normalize(query.trim().replace(/^[#!]/, ""));
    const kind = query.trim().startsWith("!") ? "voice" : query.trim().startsWith("#") ? "text" : null;
    return channels
      .filter((c) => c.id !== newsChannelId && (!kind || c.kind === kind) && (!needle || normalize(c.name).includes(needle)))
      .sort((a, b) => (a.kind === b.kind ? 0 : a.kind === "text" ? -1 : 1))
      .slice(0, 10);
  }, [channels, query, newsChannelId]);
  useEffect(() => setIndex(0), [query]);
  const go = (channelId: string) => {
    onClose();
    const channel = channels.find((c) => c.id === channelId);
    if (!channel) return;
    if (channel.kind === "voice") void enterBubble(channel);
    else void openChannel(channelId);
  };
  return createPortal(
    <Backdrop className="quick-switcher-backdrop" onClick={onClose}>
      <ModalBox className="quick-switcher" role="dialog" aria-label="Ir para canal" onClick={(e) => e.stopPropagation()} data-testid="quick-switcher">
        <input
          ref={inputRef}
          value={query}
          placeholder="Para onde?"
          aria-label="Buscar canal"
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "ArrowDown") { e.preventDefault(); setIndex((i) => Math.min(i + 1, results.length - 1)); }
            if (e.key === "ArrowUp") { e.preventDefault(); setIndex((i) => Math.max(i - 1, 0)); }
            if (e.key === "Enter" && results[index]) go(results[index].id);
            if (e.key === "Escape") onClose();
          }}
          data-testid="quick-switcher-input"
        />
        <ul role="listbox" aria-label="Canais">
          {results.map((channel, i) => (
            <li key={channel.id} role="option" aria-selected={i === index} className={`${i === index ? "selected" : ""} ${channel.id === activeChannelId ? "current" : ""}`} onMouseEnter={() => setIndex(i)} onClick={() => go(channel.id)} data-testid={`quick-${channel.id}`}>
              <span className={`channel-icon ${channel.kind}`} aria-hidden="true" />
              <span className="channel-name">{channel.name}</span>
              <span className="quick-kind">{channel.kind === "text" ? "Canal de texto" : "Sala de voz"}</span>
            </li>
          ))}
          {results.length === 0 && <li className="quick-empty">Nenhum canal com esse nome.</li>}
        </ul>
        <footer><strong>DICA:</strong> comece com <kbd>#</kbd> pra canais de texto ou <kbd>!</kbd> pra salas de voz. <kbd>Alt</kbd>+<kbd>↑</kbd>/<kbd>↓</kbd> troca de canal sem abrir isto.</footer>
      </ModalBox>
    </Backdrop>,
    document.body,
  );
};
