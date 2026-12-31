import type { ReactNode } from "react";
import { ArrowLeft, ArrowsOutSimple, Images, SidebarSimple, X } from "@phosphor-icons/react";
import { isBubble, type Channel } from "@parrot/shared";
import { Chat } from "../components/Chat";
import { MediaPanel } from "../components/MediaPanel";
import { Members } from "../components/Members";
import { SearchResults } from "../components/SearchResults";
import type { Music, Scene } from "./model";
import { MusicPanel } from "./Music";
import { Stage, type StageProps } from "./Stage";

const ICON = { size: 20, weight: "bold" } as const;

export type RoomSide = "talk" | "music" | "files";
export type TextSide = "room" | "people" | "files" | "search";

const placeOf = (channel: Channel, isHome: boolean) => (isBubble(channel) ? "da bolha" : isHome ? "da sala" : `de ${channel.name}`);
const askOf = (channel: Channel, isHome: boolean) => (isBubble(channel) ? "Conversar na bolha" : isHome ? "Conversar na sala" : `Conversar em ${channel.name}`);

const Panel = ({ title, lead, tools, className = "", label, testId, children }: { title: string; lead?: ReactNode; tools: ReactNode; className?: string; label: string; testId: string; children: ReactNode }) => (
  <aside className={`rv-side rv-glass ${className}`} aria-label={label} data-testid={testId}>
    <header className="rv-side-head">
      {lead}
      <h2>{title}</h2>
      {tools}
    </header>
    {children}
  </aside>
);

const Tool = ({ icon, label, pressed, onClick, testId }: { icon: ReactNode; label: string; pressed?: boolean; onClick: () => void; testId: string }) => (
  <button type="button" className={`rv-icon ${pressed ? "on" : ""}`} title={label} aria-label={label} aria-pressed={pressed} onClick={onClick} data-testid={testId}>{icon}</button>
);

export const RoomPanel = ({ scene, music, tab, phone, onTab, onClose }: { scene: Scene; music: Music | null; tab: RoomSide; phone: boolean; onTab: (tab: RoomSide) => void; onClose: () => void }) => {
  const { room, home } = scene;
  if (!room) return null;
  const isHome = room.id === home?.id;
  const close = <Tool icon={phone ? <X {...ICON} /> : <SidebarSimple {...ICON} />} label={tab === "music" ? "Fechar a música" : "Fechar a conversa"} onClick={onClose} testId="side-close" />;
  const back = <Tool icon={<ArrowLeft {...ICON} />} label="Voltar para a conversa" onClick={() => onTab("talk")} testId="side-back" />;
  if (tab === "music") return <Panel title="Música" label="Música" tools={close} className="music" testId="side-music"><MusicPanel music={music} inBubble={scene.inBubble} /></Panel>;
  if (tab === "files") return <Panel title={`Arquivos ${placeOf(room, isHome)}`} label="Arquivos" lead={back} tools={close} testId="side-files"><MediaPanel channel={room} /></Panel>;
  const title = `Conversa ${placeOf(room, isHome)}`;
  return (
    <Panel title={title} label={title} testId="side-talk" className="talk" tools={<><Tool icon={<Images {...ICON} />} label="Arquivos" onClick={() => onTab("files")} testId="side-files-open" />{close}</>}>
      <Chat key={room.id} channel={room} placeholder={askOf(room, isHome)} />
    </Panel>
  );
};

export const TextPanel = ({ channel, side, query, phone, stage, onSide, onRoom }: { channel: Channel | null; side: TextSide; query: string; phone: boolean; stage: StageProps; onSide: (side: TextSide | null) => void; onRoom: () => void }) => {
  const { scene } = stage;
  const close = <Tool icon={phone ? <X {...ICON} /> : <SidebarSimple {...ICON} />} label="Fechar" onClick={() => onSide(phone ? null : side === "room" ? null : "room")} testId="side-close" />;
  if (side === "search" && channel) return <div className="rv-side rv-glass plain"><SearchResults key={query} query={query} channel={channel} onClose={() => onSide(phone ? null : "room")} /></div>;
  if (side === "files" && channel) return <Panel title={`Arquivos de ${channel.name}`} label="Arquivos" tools={close} testId="media-aside"><MediaPanel channel={channel} /></Panel>;
  if (side === "people") return <Panel title="Pessoas" label="Pessoas" tools={close} className="people" testId="side-people"><Members /></Panel>;
  return (
    <aside className="rv-side mini" aria-label="A sala" data-testid="mini-room">
      <header className="rv-side-head">
        <h2>{scene.inBubble ? "Bolha" : "Sala"} <span className="rv-count">{scene.inBubble ? scene.seats.length : scene.total}</span></h2>
        <Tool icon={<ArrowsOutSimple {...ICON} />} label="Abrir a sala" onClick={onRoom} testId="mini-room-open" />
        {close}
      </header>
      <Stage {...stage} compact />
    </aside>
  );
};
