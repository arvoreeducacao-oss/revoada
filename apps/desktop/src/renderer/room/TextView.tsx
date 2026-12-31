import { useState, type ReactNode } from "react";
import { CaretLeft, Images, MagnifyingGlass, SidebarSimple, UsersThree, X } from "@phosphor-icons/react";
import type { Channel } from "@parrot/shared";
import { Chat } from "../components/Chat";
import { MessagesSkeleton } from "../components/MessagesSkeleton";
import { NewsPage } from "../components/NewsPage";
import { storage } from "../lib/api";
import { NEWS_VIEW } from "../lib/news";
import { SLOW_LINE } from "./EmptyRoom";
import type { TextSide } from "./Side";

const ICON = { size: 20, weight: "bold" } as const;

const Tool = ({ icon, label, pressed, onClick, testId }: { icon: ReactNode; label: string; pressed?: boolean; onClick: () => void; testId: string }) => (
  <button type="button" className={`rv-icon ${pressed ? "on" : ""}`} title={label} aria-label={label} aria-pressed={pressed} onClick={onClick} data-testid={testId}>{icon}</button>
);

const Waiting = ({ news, slow }: { news: boolean; slow: boolean }) => (
  <section className="chat">
    <div className="messages">{!news && <div className="messages-inner"><MessagesSkeleton /></div>}</div>
    {!news && <div className="composer" aria-hidden="true"><div className="composer-box waiting" /></div>}
    {slow && <p className="rv-empty">{SLOW_LINE}</p>}
  </section>
);

export const TextView = ({ ready, slow, channel, side, phone, onSide, onSearch, onBack }: { ready: boolean; slow: boolean; channel: Channel | null; side: TextSide | null; phone: boolean; onSide: (side: TextSide | null) => void; onSearch: (query: string) => void; onBack: () => void }) => {
  const [searching, setSearching] = useState(false);
  const [draft, setDraft] = useState("");
  const [last] = useState(storage.load);
  const toggle = (next: TextSide) => onSide(side === next ? (phone ? null : "room") : next);
  const stopSearching = () => {
    setSearching(false);
    setDraft("");
    if (side === "search") onSide(phone ? null : "room");
  };
  return (
    <main className="rv-text" data-testid="text-view">
      <header className="rv-text-head">
        {phone && <Tool icon={<CaretLeft {...ICON} />} label="Voltar para as conversas" onClick={onBack} testId="text-back" />}
        {searching && channel ? (
          <form className="rv-search" role="search" onSubmit={(event) => { event.preventDefault(); if (draft.trim()) onSearch(draft.trim()); }}>
            <MagnifyingGlass {...ICON} aria-hidden="true" />
            <input autoFocus value={draft} placeholder={`Buscar em ${channel.name}`} aria-label={`Buscar em ${channel.name}`} onChange={(event) => setDraft(event.target.value)} onKeyDown={(event) => event.key === "Escape" && stopSearching()} data-testid="header-search" />
            <Tool icon={<X {...ICON} />} label="Fechar a busca" onClick={stopSearching} testId="search-stop" />
          </form>
        ) : (
          <h1>{ready ? channel?.name ?? "Notícias" : last.talk}</h1>
        )}
        {channel && !searching && <Tool icon={<MagnifyingGlass {...ICON} />} label="Buscar nesta conversa" onClick={() => setSearching(true)} testId="search-start" />}
        {channel && <Tool icon={<Images {...ICON} />} label="Arquivos" pressed={side === "files"} onClick={() => toggle("files")} testId="toggle-media" />}
        {ready && <Tool icon={<UsersThree {...ICON} />} label="Pessoas" pressed={side === "people"} onClick={() => toggle("people")} testId="toggle-members" />}
        {!phone && side === null && <Tool icon={<SidebarSimple {...ICON} />} label="Mostrar a sala" onClick={() => onSide("room")} testId="mini-room-show" />}
      </header>
      {channel ? <Chat key={channel.id} channel={channel} /> : ready ? <NewsPage /> : <Waiting news={last.channel === NEWS_VIEW} slow={slow} />}
    </main>
  );
};
