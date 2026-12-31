import { useEffect, useState } from "react";
import type { Channel, Message } from "@parrot/shared";
import { useAppState, setState } from "../lib/store";
import { api, openChannel } from "../lib/api";
import { Avatar } from "./Avatar";
import { Icon } from "./Icon";
import { decodeMentions } from "../lib/markup";

const normalize = (text: string) => text.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
const MAX_PAGES = 12;
const time = (iso: string) => new Date(iso).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" });

export const jumpToMessage = async (message: Message) => {
  await openChannel(message.channelId);
  setState((prev) => {
    const list = prev.messages[message.channelId] ?? [];
    if (list.some((m) => m.id === message.id)) return {};
    return { messages: { ...prev.messages, [message.channelId]: [...list, message].sort((a, b) => a.createdAt.localeCompare(b.createdAt)) } };
  });
  requestAnimationFrame(() => {
    const el = document.querySelector<HTMLElement>(`[data-testid="message-${message.id}"]`);
    if (!el) return;
    el.scrollIntoView({ block: "center" });
    el.classList.add("highlighted");
    setTimeout(() => el.classList.remove("highlighted"), 2500);
  });
};

export const SearchResults = ({ query, channel, onClose }: { query: string; channel: Channel; onClose: () => void }) => {
  const { messages } = useAppState();
  const [results, setResults] = useState<Message[] | null>(null);
  useEffect(() => {
    let cancelled = false;
    (async () => {
      const needle = normalize(query.trim());
      let all = messages[channel.id] ?? (await api.messages(channel.id));
      let oldest = all[0];
      for (let page = 0; page < MAX_PAGES && oldest && all.length >= 50; page++) {
        const older = await api.messages(channel.id, oldest.id);
        if (older.length === 0) break;
        all = [...older, ...all];
        oldest = older[0];
        if (cancelled) return;
      }
      if (cancelled) return;
      setResults(all.filter((m) => normalize(decodeMentions(m.content)).includes(needle) || normalize(m.author.name).includes(needle)).reverse());
    })();
    return () => {
      cancelled = true;
    };
  }, [query, channel.id]);
  return (
    <aside className="search-results" aria-label="Resultados da busca" data-testid="search-results">
      <header>
        <span>{results === null ? "Buscando…" : `${results.length} ${results.length === 1 ? "resultado" : "resultados"}`}</span>
        <button className="icon-btn" title="Fechar busca" aria-label="Fechar busca" onClick={onClose} data-testid="search-close"><Icon name="close" size={18} /></button>
      </header>
      <div className="search-results-list">
        {results?.length === 0 && (
          <div className="search-empty">
            <strong>Nada por aqui.</strong>
            <span>Nenhuma mensagem em #{channel.name} tem "{query}".</span>
          </div>
        )}
        {results?.map((message) => (
          <div key={message.id} className="search-result">
            <span className="search-result-channel"><span className="channel-icon text" aria-hidden="true" />{channel.name}</span>
            <button className="message search-hit" onClick={() => void jumpToMessage(message)} data-testid={`search-hit-${message.id}`}>
              <Avatar user={message.author} size={40} />
              <div className="message-body">
                <div className="message-meta"><strong>{message.author.name}</strong><span className="time">{time(message.createdAt)}</span></div>
                <p>{decodeMentions(message.content)}</p>
              </div>
            </button>
          </div>
        ))}
      </div>
    </aside>
  );
};
