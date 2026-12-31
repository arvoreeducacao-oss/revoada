import { memo, useEffect, useRef, useState, type CSSProperties, type MouseEvent, type PointerEvent, type ReactNode } from "react";
import { Check, HandPalm, MicrophoneSlash, MonitorArrowUp, SpeakerSlash, VideoCamera } from "@phosphor-icons/react";
import { DEFAULT_PROFILE } from "@parrot/shared";
import { Avatar } from "../components/Avatar";
import { DisplayName } from "../components/DisplayName";
import { Video } from "../components/Video";
import { useShakenByMe } from "../lib/poke";
import { useAppState } from "../lib/store";
import { emojify } from "../lib/twemoji";
import type { Seat } from "./model";

const BURST_MS = 2000;
const ICON = { size: 16, weight: "bold" } as const;

const useSoundBurst = (userId: string, channelId: string) => {
  const { lastPlayed, sounds } = useAppState();
  const [burst, setBurst] = useState<{ key: number; emoji: string } | null>(null);
  const since = useRef(Date.now());
  useEffect(() => {
    if (!lastPlayed || lastPlayed.channelId !== channelId || lastPlayed.userId !== userId || lastPlayed.at < since.current) return;
    const emoji = lastPlayed.entrance ? lastPlayed.emoji ?? "🚪" : sounds.find((sound) => sound.id === lastPlayed.soundId)?.emoji ?? "🔊";
    setBurst({ key: lastPlayed.at, emoji });
    const timer = setTimeout(() => setBurst((current) => (current?.key === lastPlayed.at ? null : current)), BURST_MS);
    return () => clearTimeout(timer);
  }, [lastPlayed, channelId, userId, sounds]);
  return burst;
};

interface SeatState {
  id: string;
  label: string;
  icon: ReactNode;
}

export const seatStates = (seat: Seat): SeatState[] => {
  const states: SeatState[] = [];
  if (seat.hand !== null) states.push({ id: "hand", label: `Mão levantada, ${seat.hand}ª na fila`, icon: <><HandPalm {...ICON} /><span className="rv-hand-n">{seat.hand}</span></> });
  if (seat.screen) states.push({ id: "screen", label: "Compartilhando a tela", icon: <MonitorArrowUp {...ICON} /> });
  if (seat.camera) states.push({ id: "camera", label: "Câmera ligada", icon: <VideoCamera {...ICON} /> });
  if (seat.deafened) states.push({ id: "deafened", label: "Não está ouvindo ninguém", icon: <SpeakerSlash {...ICON} /> });
  else if (seat.muted) states.push({ id: "muted", label: "Microfone desligado", icon: <MicrophoneSlash {...ICON} /> });
  if (seat.silenced) states.push({ id: "silenced", label: "Silenciado só para você", icon: <SpeakerSlash {...ICON} /> });
  return states;
};

const FACE_BORDER = 3;

export const Face = ({ seat, size }: { seat: Seat; size: number }) => {
  const track = seat.tile?.cameraTrack ?? null;
  const framed = (seat.user?.profile ?? DEFAULT_PROFILE).frame !== "none";
  return (
    <span className={`rv-face ${seat.speaking ? "speaking" : ""} ${framed ? "framed" : ""}`} style={{ width: size, height: size, "--ring": `${Math.max(FACE_BORDER, size * 0.036)}px` } as CSSProperties}>
      {track ? <span className="rv-cam"><Video track={track} mirror={seat.isMe} /></span> : <Avatar user={seat.user} size={size} />}
    </span>
  );
};

interface PersonProps {
  seat: Seat;
  channelId: string;
  x: number;
  y: number;
  size: number;
  picked?: boolean;
  picking?: boolean;
  menuOpen?: boolean;
  loose?: boolean;
  dragging?: boolean;
  target?: boolean;
  grown?: boolean;
  onOpen: (seat: Seat, anchor: DOMRect) => void;
  onGrab?: (seat: Seat, event: PointerEvent<HTMLButtonElement>) => void;
}

export const Person = memo(({ seat, channelId, x, y, size, picked = false, picking = false, menuOpen = false, loose = false, dragging = false, target = false, grown = false, onOpen, onGrab }: PersonProps) => {
  const burst = useSoundBurst(seat.userId, channelId);
  const nudged = useShakenByMe(seat.userId);
  const states = seatStates(seat);
  const name = seat.isMe ? "Você" : seat.name;
  const open = (event: MouseEvent<HTMLButtonElement>) => {
    event.preventDefault();
    onOpen(seat, event.currentTarget.getBoundingClientRect());
  };
  return (
    <button
      type="button"
      className={["rv-person", picking && "picking", picked && "picked", loose && "loose", dragging && "dragging", target && "target", grown && "from-glass"].filter(Boolean).join(" ")}
      style={{ transform: `translate(${x}px, ${y}px) translate(-50%, -50%)`, "--size": `${size}px` } as CSSProperties}
      aria-label={[name, ...states.map((state) => state.label), seat.speaking ? "falando" : ""].filter(Boolean).join(", ")}
      aria-haspopup={picking ? undefined : "dialog"}
      aria-expanded={picking ? undefined : menuOpen}
      aria-pressed={picking ? picked : undefined}
      disabled={picking && seat.isMe}
      onClick={open}
      onContextMenu={open}
      onPointerDown={onGrab ? (event) => onGrab(seat, event) : undefined}
      onDragStart={(event) => event.preventDefault()}
      data-testid={`person-${seat.userId}`}
    >
      <span className={nudged ? "nudged-member" : undefined}><Face seat={seat} size={size} /></span>
      {picked && <span className="rv-check" aria-hidden="true"><Check size={16} weight="bold" /></span>}
      {burst && <span key={burst.key} className="rv-burst" aria-hidden="true">{emojify(burst.emoji)}</span>}
      <span className="rv-name" aria-hidden="true">
        {states.map((state) => <span key={state.id} className="rv-state">{state.icon}</span>)}
        {seat.user ? <DisplayName user={{ ...seat.user, name }} /> : name}
      </span>
    </button>
  );
});
Person.displayName = "Person";

export const Ghost = ({ user, x, y, size }: { user: Seat["user"]; x: number; y: number; size: number }) => (
  <span className="rv-person ghost" style={{ transform: `translate(${x}px, ${y}px) translate(-50%, -50%)`, "--size": `${size}px` } as CSSProperties} role="status" data-testid={`calling-${user?.id}`}>
    <span className="rv-face" style={{ width: size, height: size }}><Avatar user={user} size={size} /></span>
    <span className="rv-name">Chamando…</span>
  </span>
);
