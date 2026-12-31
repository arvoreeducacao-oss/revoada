import { useEffect, useMemo, useRef, useSyncExternalStore } from "react";
import { onHostControl, onRoomHost, roomHost, type HostRoom } from "../lib/host-room";
import { useVoiceState, voice } from "../lib/voice";
import { useMicFailed } from "./Controls";
import type { Scene } from "./model";

export const useHostRoom = (scene: Scene, title: string, since: number | null) => {
  const host = useSyncExternalStore(onRoomHost, roomHost);
  const { status, micEnabled } = useVoiceState();
  const micFailed = useMicFailed();
  const connected = status === "connected";
  const muted = !micEnabled || micFailed;
  const shown = useRef(false);
  const { here } = scene;

  const names = here ? JSON.stringify(scene.seats.filter((seat) => !seat.isMe).map((seat) => seat.name)) : null;
  const room = useMemo<HostRoom | null>(
    () => (names === null || since === null ? null : { title, people: JSON.parse(names) as string[], since, muted, connected }),
    [names, since, title, muted, connected],
  );

  useEffect(() => {
    if (!host) return;
    if (room && (room.connected || shown.current)) {
      shown.current = true;
      host.show(room);
    } else if (!here && shown.current) {
      shown.current = false;
      host.leave();
    }
  }, [host, here, room]);

  useEffect(() => {
    if (!host) return;
    return onHostControl((control) => {
      if (control === "leave") void voice.leave();
      else void (micFailed ? voice.setMicEnabled(true) : voice.toggleMic());
    });
  }, [host, micFailed]);
};
