import type { ReactNode } from "react";
import { ArrowsOutSimple, CirclesThreePlus, HandWaving, MonitorPlay, SpeakerHigh, SpeakerSlash, UserCircle } from "@phosphor-icons/react";
import { customStatusOf, isBubble, presenceLabel, statusClockTime } from "@parrot/shared";
import { Avatar } from "../components/Avatar";
import { DisplayName } from "../components/DisplayName";
import { TileMenu } from "../components/TileMenu";
import { callToBubble } from "../lib/bubbles";
import { pokeMember } from "../lib/poke";
import { openProfileCard } from "../lib/profile";
import { useAppState } from "../lib/store";
import { Emoji } from "../lib/twemoji";
import { useVoiceState, voice } from "../lib/voice";
import type { Seat } from "./model";

export const MenuItem = ({ icon, children, hint, onClick, pressed, testId }: { icon: ReactNode; children: ReactNode; hint?: string; onClick: () => void; pressed?: boolean; testId?: string }) => (
  <button type="button" className="rv-item" onClick={onClick} aria-pressed={pressed} data-testid={testId}>
    {icon}
    <span className="rv-item-text">{children}</span>
    {hint && <span className="rv-item-hint">{hint}</span>}
  </button>
);

const Volume = ({ label, value, muted, onChange }: { label: string; value: number; muted: boolean; onChange: (value: number) => void }) => (
  <label className="rv-volume">
    <span className="sr-only">{label}</span>
    {muted ? <SpeakerSlash size={20} weight="bold" aria-hidden="true" /> : <SpeakerHigh size={20} weight="bold" aria-hidden="true" />}
    <input type="range" min={0} max={200} value={value} disabled={muted} onChange={(event) => onChange(Number(event.target.value))} />
    <span className="rv-volume-value">{muted ? "Mudo" : `${value}%`}</span>
  </label>
);

export interface PersonMenuTarget {
  seat: Seat;
  channelId: string;
  anchor: DOMRect;
}

export const PersonMenu = ({ target, sameRoom, onWatch, onClose }: { target: PersonMenuTarget; sameRoom: boolean; onWatch: (kind: "screen" | "camera") => void; onClose: () => void }) => {
  const { channels, voice: participants, me } = useAppState();
  const voiceState = useVoiceState();
  const { seat, channelId, anchor } = target;
  const { userId, user } = seat;
  const here = channels.find((channel) => channel.id === voiceState.channelId);
  const callsHere = here !== undefined && isBubble(here);
  const canPoke = participants.some((participant) => participant.userId === me?.id);
  const status = customStatusOf(user);
  const muted = voiceState.locallyMuted[userId] ?? false;
  const screenMuted = voiceState.screenMuted[userId] ?? false;
  const run = (action: () => void) => () => {
    onClose();
    action();
  };
  return (
    <TileMenu x={anchor.right + 8} y={anchor.top} onClose={onClose}>
      <div className="rv-menu" role="dialog" aria-label={seat.isMe ? "Você" : user?.name ?? seat.name} data-testid={`person-menu-${userId}`}>
        <header className="rv-menu-head">
          <Avatar user={user} size={44} />
          <span>
            <strong>{user ? <DisplayName user={user} /> : seat.name}</strong>
            <small>{status ? <><Emoji emoji={status.emoji} /> {status.text}{status.expiresAt ? ` até ${statusClockTime(status.expiresAt)}` : ""}</> : user ? presenceLabel(user.status) : ""}</small>
          </span>
        </header>
        {!seat.isMe && !(callsHere && sameRoom) && (
          <button type="button" className="rv-btn primary wide" onClick={run(() => void callToBubble([userId]))} data-testid="call-to-bubble">
            <CirclesThreePlus size={20} weight="bold" />
            {callsHere ? "Chamar para esta bolha" : "Chamar para uma bolha"}
          </button>
        )}
        {!seat.isMe && sameRoom && <Volume label={`Volume de ${seat.name}`} value={voiceState.participantVolumes[userId] ?? 100} muted={muted} onChange={(value) => voice.setParticipantVolume(userId, value)} />}
        {!seat.isMe && sameRoom && seat.tile?.screenAudio && (
          <>
            <span className="rv-menu-label">Som da tela</span>
            <Volume label={`Volume da tela de ${seat.name}`} value={voiceState.screenVolumes[userId] ?? 100} muted={screenMuted} onChange={(value) => voice.setScreenVolume(userId, value)} />
          </>
        )}
        <hr />
        {seat.tile?.screenTrack && <MenuItem icon={<MonitorPlay size={20} weight="bold" />} onClick={run(() => onWatch("screen"))}>Ver a tela</MenuItem>}
        {seat.tile?.cameraTrack && <MenuItem icon={<ArrowsOutSimple size={20} weight="bold" />} onClick={run(() => onWatch("camera"))}>Ampliar a câmera</MenuItem>}
        {!seat.isMe && canPoke && <MenuItem icon={<HandWaving size={20} weight="bold" />} onClick={run(() => void pokeMember(userId, channelId))} testId={`poke-${userId}`}>Cutucar</MenuItem>}
        <MenuItem icon={<UserCircle size={20} weight="bold" />} onClick={run(() => openProfileCard(userId, anchor))}>{seat.isMe ? "Ver meu perfil" : "Ver perfil"}</MenuItem>
        {!seat.isMe && sameRoom && (
          <MenuItem icon={muted ? <SpeakerHigh size={20} weight="bold" /> : <SpeakerSlash size={20} weight="bold" />} pressed={muted} onClick={() => voice.setLocallyMuted(userId, !muted)}>
            {muted ? "Voltar a ouvir" : "Silenciar só para mim"}
          </MenuItem>
        )}
      </div>
    </TileMenu>
  );
};
