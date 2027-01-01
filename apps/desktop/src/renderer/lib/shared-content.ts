import { useSyncExternalStore } from "react";
import { ATTACHMENTS_PER_MESSAGE, attachmentMaxBytes } from "@parrot/shared";

type SharedPart = { kind: "text"; text: string } | { kind: "file"; name: string; mime: string } | { kind: "chunk"; base64: string } | { kind: "end" };

export interface SharedContent {
  text: string;
  files: File[];
}

type Arrival = SharedContent | "arriving" | null;

interface Share {
  content: Arrival;
  channelId: string | null;
}

interface PhoneAppHost extends EventTarget {
  ReactNativeWebView?: { postMessage: (message: string) => void };
}

const SHARE_HASH = /^#share(=|&|$)/;
const READY_MESSAGE = "tools-app-share-ready";
const SHARED_EVENT = "toolsappshared";
const NOTHING: Share = { content: null, channelId: null };

let share = NOTHING;
let stopReceiving = () => {};
const listeners = new Set<() => void>();

const set = (next: Share) => {
  share = next;
  listeners.forEach((listener) => listener());
};

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
};

export const sharedContent = {
  get: () => share,
  sendTo: (channelId: string) => set({ ...share, channelId }),
  askWhere: () => set({ ...share, channelId: null }),
  clear: () => {
    stopReceiving();
    set(NOTHING);
  },
};

export const useSharedContent = () => useSyncExternalStore(subscribe, sharedContent.get);

const bytesOf = (base64: string) => Uint8Array.from(atob(base64), (letter) => letter.charCodeAt(0));

export const receiveShared = (onChange: (content: Arrival) => void, host: PhoneAppHost = window) => {
  const app = host.ReactNativeWebView;
  if (!app) return () => undefined;
  const texts: string[] = [];
  const files: { name: string; mime: string; size: number; room: number; pieces: ReturnType<typeof bytesOf>[] }[] = [];
  const addFile = (name: string, mime: string) => files.push({ name, mime, size: 0, room: files.length < ATTACHMENTS_PER_MESSAGE ? attachmentMaxBytes(mime) : 0, pieces: [] });
  const addPiece = (base64: string) => {
    const file = files.at(-1);
    if (!file || file.size > file.room) return;
    const piece = bytesOf(base64);
    file.size += piece.byteLength;
    file.pieces.push(piece);
  };
  let started = false;
  const hear = (event: Event) => {
    const part = (event as CustomEvent<SharedPart | undefined>).detail;
    if (part?.kind === "text") texts.push(part.text);
    if (part?.kind === "file") addFile(part.name, part.mime);
    if (part?.kind === "chunk") addPiece(part.base64);
    if (part?.kind === "end") {
      stop();
      const content = { text: texts.join("\n\n"), files: files.map(({ name, mime, pieces }) => new File(pieces, name, { type: mime })) };
      onChange(content.text || content.files.length > 0 ? content : null);
    } else if (!started) {
      started = true;
      onChange("arriving");
    }
  };
  const stop = () => host.removeEventListener(SHARED_EVENT, hear);
  host.addEventListener(SHARED_EVENT, hear);
  app.postMessage(JSON.stringify({ type: READY_MESSAGE }));
  return stop;
};

export const talkAskedIn = (hash: string) => (SHARE_HASH.test(hash) ? new URLSearchParams(hash.slice(1)).get("to") || null : null);

export const watchShares = () => {
  const look = () => {
    if (!SHARE_HASH.test(window.location.hash)) return;
    const channelId = talkAskedIn(window.location.hash);
    window.history.replaceState(null, "", window.location.pathname + window.location.search);
    stopReceiving();
    stopReceiving = receiveShared((content) => set({ content, channelId: content ? channelId : null }));
  };
  look();
  window.addEventListener("hashchange", look);
  return () => {
    stopReceiving();
    window.removeEventListener("hashchange", look);
  };
};
