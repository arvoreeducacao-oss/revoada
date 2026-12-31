import { STORE_FRAME_PORT, STORE_FRAME_READY, STORE_GAME_CLOSE, storeGameWillReopen, type StoreFromFrame, type StoreToFrame } from "@parrot/shared";

const READY_TIMEOUT_MS = 15_000;

export type FrameEnd = { kind: "left" } | { kind: "lost" } | { kind: "refused"; reason: string };

interface FrameLink {
  frame: HTMLIFrameElement;
  openSocket: () => WebSocket;
  onConnected: () => void;
  onSave: (items: Record<string, string>) => void;
  onEnd: (end: FrameEnd) => void;
  record: (ms: number, onSample: (sample: { ms: number; level: number }) => void) => Promise<{ blob: Blob; durationMs: number } | null>;
  stopRecording: () => void;
}

export const linkGameFrame = ({ frame, openSocket, onConnected, onSave, onEnd, record, stopRecording }: FrameLink) => {
  let live: { socket: WebSocket; port: MessagePort } | null = null;
  const readyTimer = setTimeout(() => onEnd({ kind: "refused", reason: "o jogo não abriu" }), READY_TIMEOUT_MS);

  const drop = () => {
    const link = live;
    live = null;
    if (link) stopRecording();
    link?.port.close();
    link?.socket.close();
  };

  const connect = () => {
    clearTimeout(readyTimer);
    const { port1: port, port2 } = new MessageChannel();
    const socket = openSocket();
    const link = { socket, port };
    const waiting: string[] = [];
    const tell = (message: StoreToFrame) => port.postMessage(message);
    live = link;
    socket.onopen = () => {
      for (const text of waiting.splice(0)) socket.send(text);
      onConnected();
    };
    socket.onmessage = (event) => tell(JSON.parse(String(event.data)) as StoreToFrame);
    socket.onclose = (event) => {
      if (live !== link) return;
      drop();
      if (storeGameWillReopen(event.code)) onEnd({ kind: "lost" });
      else if (event.code === STORE_GAME_CLOSE.sessionClosed || event.code === STORE_GAME_CLOSE.outsideRoom) onEnd({ kind: "left" });
      else onEnd({ kind: "refused", reason: event.reason });
    };
    port.onmessage = ({ data: message }: MessageEvent<StoreFromFrame>) => {
      if (message.t === "save") return onSave(message.items);
      if (message.t === "leave") {
        drop();
        onEnd({ kind: "left" });
        return;
      }
      if (message.t === "stopRecording") return stopRecording();
      if (message.t === "record") {
        void record(message.ms, (sample) => tell({ t: "recording", ...sample })).then((take) => tell({ t: "recorded", audio: take?.blob ?? null, ms: take?.durationMs ?? 0 }));
        return;
      }
      const text = JSON.stringify(message);
      if (socket.readyState === WebSocket.OPEN) socket.send(text);
      else if (socket.readyState === WebSocket.CONNECTING) waiting.push(text);
    };
    frame.contentWindow?.postMessage(STORE_FRAME_PORT, "*", [port2]);
  };

  const onMessage = (event: MessageEvent) => {
    if (event.source !== frame.contentWindow || event.data !== STORE_FRAME_READY) return;
    if (live) drop();
    connect();
  };

  window.addEventListener("message", onMessage);
  return () => {
    clearTimeout(readyTimer);
    window.removeEventListener("message", onMessage);
    drop();
  };
};
