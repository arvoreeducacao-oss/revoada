import { useState, type ReactNode } from "react";
import { Broom, Infinity as InfinityIcon, Microphone, MicrophoneSlash, MonitorPlay, MusicNotes, MusicNotesSimple, Pause, Play, SkipForward, SpeakerHigh, SpeakerSlash } from "@phosphor-icons/react";
import { MUSIC_ID, type CardAction, type PlayerCard } from "@parrot/shared";
import { CardActions, Cover, PlayerProgress, TrackTitle, isPlayerDone, joinMeta, requesterOf, usePlayerProgress } from "../components/Card";
import { QueueRow, StageAsk } from "../components/MusicQueue";
import { api } from "../lib/api";
import { showNotice } from "../lib/rooms";
import { useVoiceState, voice } from "../lib/voice";
import { videoOf } from "./Focus";
import type { Music } from "./model";

const BAR_ICONS = new Set(["play", "pause", "skip"]);
const CHIP_ICON = { size: 20, weight: "bold", "aria-hidden": true } as const;

const playing = (music: Music | null): PlayerCard | null => (music?.stage.player && !isPlayerDone(music.stage.player) ? music.stage.player : null);

const artistOf = (card: PlayerCard) => joinMeta([requesterOf(card.track, true), card.track.source]);

const act = async (music: Music, action: CardAction) => {
  try {
    await api.sendStageAction(music.channelId, action.id);
  } catch (error) {
    showNotice({ tone: "error", text: (error as Error).message });
  }
};

const Line = ({ card }: { card: PlayerCard }) => {
  const { percent } = usePlayerProgress(card);
  return <span className="rv-line" aria-hidden="true"><i style={{ width: `${percent ?? 0}%` }} /></span>;
};

export const MusicNow = ({ music, open, inBubble, onOpen }: { music: Music | null; open: boolean; inBubble: boolean; onOpen: () => void }) => {
  const card = playing(music);
  const [busy, setBusy] = useState<string | null>(null);
  if (!music || !card) {
    const searching = music?.stage.searching;
    return (
      <button type="button" className="rv-music idle" aria-expanded={open} onClick={onOpen} data-testid="music-open">
        <span className="rv-music-cover empty" aria-hidden="true"><MusicNotes size={24} weight="bold" /></span>
        <span className="rv-music-text"><span className="rv-music-ask">{searching ? `Procurando “${searching}”` : "Pedir uma música"}</span></span>
      </button>
    );
  }
  const away = inBubble && !music.audible;
  return (
    <div className="rv-music" data-testid="music-now">
      <button type="button" className="rv-music-open" aria-expanded={open} aria-label={`${card.track.title}. Abrir a música`} onClick={onOpen} data-testid="music-open">
        <span className="rv-music-cover"><Cover key={card.track.thumbUrl ?? ""} track={card.track} iconSize={24} /></span>
        <span className="rv-music-text">
          <strong>{card.track.title}</strong>
          <small>{away ? "Tocando na sala" : artistOf(card)}</small>
          <Line card={card} />
        </span>
      </button>
      {card.actions
        .filter((action) => action.icon && BAR_ICONS.has(action.icon))
        .map((action) => (
          <button
            key={action.id}
            type="button"
            className="rv-music-btn"
            title={action.label}
            aria-label={action.label}
            aria-busy={busy === action.id || undefined}
            disabled={action.disabled || busy !== null}
            onClick={() => {
              setBusy(action.id);
              void act(music, action).finally(() => setBusy(null));
            }}
            data-testid={`music-${action.icon}`}
          >
            {action.icon === "pause" ? <Pause size={24} weight="bold" /> : action.icon === "play" ? <Play size={24} weight="bold" /> : <SkipForward size={24} weight="bold" />}
          </button>
        ))}
    </div>
  );
};

const MusicVolume = () => {
  const { participantVolumes, locallyMuted } = useVoiceState();
  const muted = locallyMuted[MUSIC_ID] ?? false;
  const value = participantVolumes[MUSIC_ID] ?? 100;
  const label = muted ? "Voltar a ouvir a música" : "Parar de ouvir a música";
  return (
    <div className="rv-volume">
      <button type="button" className="rv-icon" title={label} aria-label={label} aria-pressed={muted} onClick={() => voice.setLocallyMuted(MUSIC_ID, !muted)} data-testid="music-mute">
        {muted ? <SpeakerSlash size={20} weight="bold" /> : <SpeakerHigh size={20} weight="bold" />}
      </button>
      <input type="range" min={0} max={200} value={value} disabled={muted} aria-label="Volume da música, só para você" aria-valuetext={`${value}%`} onChange={(event) => voice.setParticipantVolume(MUSIC_ID, Number(event.target.value))} data-testid="music-volume" />
      <span className="rv-volume-value">{muted ? "Mudo" : `${value}%`}</span>
    </div>
  );
};

const Chip = ({ icon, on, disabled, onClick, testId, children }: { icon: ReactNode; on?: boolean; disabled?: boolean; onClick: () => void; testId: string; children: string }) => (
  <button type="button" className={`rv-chip ${on ? "on" : ""}`} aria-pressed={on} disabled={disabled} onClick={onClick} data-testid={testId}>{icon}{children}</button>
);

const MusicChips = ({ music }: { music: Music }) => {
  const { watchingMusic } = useVoiceState();
  const { stage, audible } = music;
  const actionOf = (id: string) => stage.actions.find((action) => action.id === id);
  const [radio, listen, clear] = [actionOf("radio"), actionOf("listen"), actionOf("clear")];
  return (
    <div className="rv-chips">
      {radio && <Chip icon={<InfinityIcon {...CHIP_ICON} />} on={stage.radio} onClick={() => void act(music, radio)} testId="music-radio">{stage.radio ? "Rádio ligado" : "Ligar o rádio"}</Chip>}
      {listen && <Chip icon={stage.listening ? <Microphone {...CHIP_ICON} /> : <MicrophoneSlash {...CHIP_ICON} />} on={stage.listening} onClick={() => void act(music, listen)} testId="music-listen">{listen.label}</Chip>}
      {audible && videoOf(music) && <Chip icon={<MonitorPlay {...CHIP_ICON} />} on={watchingMusic} onClick={() => voice.setWatchingMusic(!watchingMusic)} testId="music-video-toggle">{watchingMusic ? "Fechar o vídeo" : "Ver o vídeo"}</Chip>}
      {clear && <Chip icon={<Broom {...CHIP_ICON} />} onClick={() => void act(music, clear)} testId="music-clear">Limpar a fila</Chip>}
    </div>
  );
};

export const MusicPanel = ({ music, inBubble }: { music: Music | null; inBubble: boolean }) => {
  const card = playing(music);
  const onAction = (actionId: string) => (music ? api.sendStageAction(music.channelId, actionId) : Promise.resolve());
  const stage = music?.stage;
  return (
    <div className="rv-music-panel" data-testid="music-panel">
      <div className="rv-music-scroll">
        {card ? (
          <section className="rv-player">
            <Cover key={card.track.thumbUrl ?? ""} track={card.track} iconSize={48} />
            <TrackTitle track={card.track} className="rv-player-title" />
            <span className="rv-player-by">{inBubble && !music?.audible ? "Tocando na sala. Na bolha você não ouve." : artistOf(card)}</span>
            <PlayerProgress card={card} onAction={onAction} />
            <CardActions actions={card.actions} onAction={onAction} round className="rv-player-actions" testIdPrefix="music-action" />
            {music?.audible && <MusicVolume />}
          </section>
        ) : (
          <div className="rv-nothing"><MusicNotesSimple size={32} weight="bold" aria-hidden="true" /><strong>Nada tocando</strong></div>
        )}
        {(stage?.searching || stage?.lastAct) && <p className="rv-music-news" role="status" data-testid="music-news">{stage.searching ? `Procurando “${stage.searching}”` : stage.lastAct}</p>}
        {music && <MusicChips music={music} />}
        {stage && stage.queue.length > 0 && (
          <section className="rv-queue">
            <h3>A seguir</h3>
            <ol>{stage.queue.map((item, index) => <QueueRow key={`${index}-${item.track.url ?? item.track.title}`} item={item} index={index} onAction={onAction} />)}</ol>
          </section>
        )}
      </div>
      <StageAsk />
    </div>
  );
};
