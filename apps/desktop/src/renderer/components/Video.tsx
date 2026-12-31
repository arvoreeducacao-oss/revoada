import { useEffect, useRef } from "react";
import type { Track } from "livekit-client";

export const Video = ({ track, mirror, className }: { track: Track; mirror?: boolean; className?: string }) => {
  const ref = useRef<HTMLVideoElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    track.attach(el);
    return () => {
      track.detach(el);
    };
  }, [track]);
  return <video ref={ref} className={`${className ?? ""} ${mirror ? "mirror" : ""}`} autoPlay playsInline muted />;
};
