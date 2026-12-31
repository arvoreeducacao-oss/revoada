import { useEffect, useRef, useState } from "react";
import type { PlayerCard } from "@parrot/shared";
import { elapsedOf } from "./Card";

const YOUTUBE_ORIGINS = ["https://www.youtube.com", "https://www.youtube-nocookie.com"];
const DRIFT_TOLERANCE_MS = 2500;
const SEEK_COOLDOWN_MS = 3000;

export const youtubeIdOf = (url: string | null) => url?.match(/(?:youtube\.com\/(?:watch\?(?:.*&)?v=|embed\/|shorts\/|live\/)|youtu\.be\/)([\w-]{11})/)?.[1] ?? null;

const embedUrl = (videoId: string, startMs: number) => {
  const params = new URLSearchParams({ enablejsapi: "1", autoplay: "1", controls: "0", rel: "0", iv_load_policy: "3", disablekb: "1", playsinline: "1", start: String(Math.floor(startMs / 1000)) });
  return `https://www.youtube.com/embed/${videoId}?${params}`;
};

type WidgetMessage = { event?: string; info?: unknown };
const parseWidgetMessage = (data: unknown): WidgetMessage | null => {
  if (typeof data !== "string") return null;
  try {
    const parsed = JSON.parse(data) as unknown;
    return parsed && typeof parsed === "object" ? (parsed as WidgetMessage) : null;
  } catch {
    return null;
  }
};

export const StageVideo = ({ card, videoId, volume, muted, onUnavailable }: { card: PlayerCard; videoId: string; volume: number; muted: boolean; onUnavailable: () => void }) => {
  const frame = useRef<HTMLIFrameElement>(null);
  const cardRef = useRef(card);
  const lastSeekAt = useRef(0);
  const [src] = useState(() => embedUrl(videoId, elapsedOf(card)));
  cardRef.current = card;

  const send = (func: string, args: unknown[] = []) => frame.current?.contentWindow?.postMessage(JSON.stringify({ event: "command", func, args }), "*");
  const applyState = () => send(cardRef.current.state === "paused" ? "pauseVideo" : "playVideo");
  const applyVolume = () => {
    send(muted ? "mute" : "unMute");
    send("setVolume", [volume]);
  };
  const seekToLive = () => {
    lastSeekAt.current = Date.now();
    send("seekTo", [elapsedOf(cardRef.current) / 1000, true]);
  };

  useEffect(() => {
    const onMessage = (event: MessageEvent) => {
      if (!YOUTUBE_ORIGINS.includes(event.origin) || event.source !== frame.current?.contentWindow) return;
      const message = parseWidgetMessage(event.data);
      if (!message) return;
      if (message.event === "onReady") {
        applyVolume();
        applyState();
        return;
      }
      if (message.event === "onError") {
        onUnavailable();
        return;
      }
      if (message.event !== "infoDelivery" || cardRef.current.state !== "playing") return;
      const info = message.info as { currentTime?: number; playerState?: number } | undefined;
      if (typeof info?.currentTime !== "number" || info.playerState !== 1) return;
      const driftMs = Math.abs(info.currentTime * 1000 - elapsedOf(cardRef.current));
      if (driftMs > DRIFT_TOLERANCE_MS && Date.now() - lastSeekAt.current > SEEK_COOLDOWN_MS) seekToLive();
    };
    window.addEventListener("message", onMessage);
    return () => window.removeEventListener("message", onMessage);
  }, [onUnavailable]);

  useEffect(() => {
    applyState();
    if (card.state === "playing") seekToLive();
  }, [card.state, card.positionMs, card.at]);

  useEffect(applyVolume, [volume, muted]);

  const listen = () => frame.current?.contentWindow?.postMessage(JSON.stringify({ event: "listening", id: "parrot-stage", channel: "widget" }), "*");

  return (
    <div className="stage-video" data-testid="stage-video">
      <iframe ref={frame} src={src} title={card.track.title} allow="autoplay; encrypted-media" referrerPolicy="strict-origin-when-cross-origin" onLoad={listen} tabIndex={-1} />
    </div>
  );
};
