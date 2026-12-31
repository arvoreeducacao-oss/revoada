import { useCallback, useEffect, useRef, useState } from "react";
import { X } from "@phosphor-icons/react";
import { MUSIC_ID, type PlayerCard } from "@parrot/shared";
import { isPlayerDone } from "../components/Card";
import { DisplayName } from "../components/DisplayName";
import { FocusTools } from "../components/FocusTools";
import { LiveAudioTool } from "../components/LiveAudio";
import { StageVideo, youtubeIdOf } from "../components/StageVideo";
import { StoreGameStage } from "../components/StoreGameStage";
import { Video } from "../components/Video";
import { showNotice } from "../lib/rooms";
import { useVoiceState, voice, type VoiceTile } from "../lib/voice";
import { percentForEmbed } from "../lib/volume";
import type { Music, Scene, Seat } from "./model";

export type WatchKind = "screen" | "camera";
export interface Watch {
  userId: string;
  kind: WatchKind;
}

const trackOf = (tile: VoiceTile | null | undefined, kind: WatchKind) => (kind === "screen" ? tile?.screenTrack : tile?.cameraTrack) ?? null;

export const videoOf = (music: Music | null): { card: PlayerCard; videoId: string } | null => {
  const card = music?.stage.player;
  if (!card || isPlayerDone(card)) return null;
  const videoId = youtubeIdOf(card.track.url);
  return videoId ? { card, videoId } : null;
};

export const useWatch = (scene: Scene) => {
  const [chosen, setChosen] = useState<Watch | null>(null);
  const [closed, setClosed] = useState<ReadonlySet<string>>(new Set());
  const screens = scene.here ? scene.seats.filter((seat) => seat.tile?.screenTrack) : [];
  const live = screens.map((seat) => seat.userId).join(",");
  useEffect(() => {
    const sharing = new Set(live.split(","));
    setClosed((prev) => (prev.size > 0 && [...prev].some((userId) => !sharing.has(userId)) ? new Set([...prev].filter((userId) => sharing.has(userId))) : prev));
  }, [live]);
  const seatOf = (watch: Watch) => scene.seats.find((seat) => seat.userId === watch.userId && trackOf(seat.tile, watch.kind));
  const auto = screens.find((seat) => !closed.has(seat.userId));
  const watch = chosen && seatOf(chosen) ? chosen : auto ? { userId: auto.userId, kind: "screen" as const } : null;
  const open = useCallback((next: Watch) => {
    setClosed((prev) => new Set([...prev].filter((userId) => userId !== next.userId)));
    setChosen(next);
  }, []);
  const close = () => {
    setChosen(null);
    setClosed(new Set(screens.map((seat) => seat.userId)));
  };
  return { watch, seat: watch ? seatOf(watch) ?? null : null, screens, open, close };
};

const CloseTool = ({ label, onClick }: { label: string; onClick: () => void }) => (
  <button type="button" className="focus-tool" title={label} aria-label={label} onClick={onClick} data-testid="focus-close"><X size={18} weight="bold" /></button>
);

export const WatchArea = ({ seat, kind, expanded, onToggleExpanded, onClose }: { seat: Seat; kind: WatchKind; expanded: boolean; onToggleExpanded: () => void; onClose: () => void }) => {
  const area = useRef<HTMLDivElement>(null);
  const track = trackOf(seat.tile, kind);
  const label = `${kind === "screen" ? "Tela de" : "Câmera de"} `;
  return (
    <div className={`focus-area rv-watch ${kind}`} ref={area} data-testid={`watch-${seat.userId}-${kind}`}>
      {track && <Video track={track} mirror={kind === "camera" && seat.isMe} />}
      <span className="rv-name rv-watch-name">
        {seat.isMe ? (kind === "screen" ? "Sua tela" : "Sua câmera") : <>{label}{seat.user ? <DisplayName user={{ ...seat.user, name: seat.name }} /> : seat.name}</>}
      </span>
      <FocusTools expanded={expanded} onToggleExpanded={onToggleExpanded} fullscreenTarget={area} withFullscreen>
        {kind === "screen" && seat.tile?.screenAudio && !seat.isMe && <LiveAudioTool identity={seat.userId} />}
        <CloseTool label="Voltar para as pessoas" onClick={onClose} />
      </FocusTools>
    </div>
  );
};

export const MusicVideo = ({ music, expanded, onToggleExpanded }: { music: Music; expanded: boolean; onToggleExpanded: () => void }) => {
  const area = useRef<HTMLDivElement>(null);
  const { participantVolumes, locallyMuted, deafened } = useVoiceState();
  const video = videoOf(music);
  useEffect(() => {
    voice.setMusicVideoLive(true);
    return () => voice.setMusicVideoLive(false);
  }, []);
  const onUnavailable = useCallback(() => {
    voice.setWatchingMusic(false);
    showNotice({ tone: "info", text: "Esse vídeo não deixa embutir. Ficou só o áudio." });
  }, []);
  if (!video) return null;
  return (
    <div className="focus-area rv-watch video" ref={area} data-testid="music-video">
      <StageVideo key={video.videoId} card={video.card} videoId={video.videoId} volume={percentForEmbed(participantVolumes[MUSIC_ID] ?? 100)} muted={deafened || (locallyMuted[MUSIC_ID] ?? false)} onUnavailable={onUnavailable} />
      <FocusTools expanded={expanded} onToggleExpanded={onToggleExpanded} fullscreenTarget={area} withFullscreen>
        <CloseTool label="Fechar o vídeo" onClick={() => voice.setWatchingMusic(false)} />
      </FocusTools>
    </div>
  );
};

export const GameArea = ({ shown }: { shown: boolean }) => (
  <div className="focus-area" style={shown ? undefined : { display: "none" }}>
    <StoreGameStage />
  </div>
);

export const OtherScreens = ({ screens, watching, onOpen }: { screens: Seat[]; watching: string | null; onOpen: (watch: Watch) => void }) => {
  const others = screens.filter((seat) => seat.userId !== watching);
  if (others.length === 0) return null;
  return (
    <div className="rv-screens">
      {others.map((seat) => {
        const track = seat.tile?.screenTrack;
        return (
          <button key={seat.userId} type="button" className="rv-screen" aria-label={`Ver a tela de ${seat.name}`} onClick={() => onOpen({ userId: seat.userId, kind: "screen" })} data-testid={`other-screen-${seat.userId}`}>
            {track && <Video track={track} />}
            <span className="rv-name">{seat.isMe ? "Sua tela" : seat.name}</span>
          </button>
        );
      })}
    </div>
  );
};
