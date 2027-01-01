import { useSyncExternalStore } from "react";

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

const SHARE_HASH = "#share";
const READY_MESSAGE = "tools-app-share-ready";
const SHARED_EVENT = "toolsappshared";
const NOTHING: Share = { content: null, channelId: null };

let share = NOTHING;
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
  clear: () => set(NOTHING),
};

export const useSharedContent = () => useSyncExternalStore(subscribe, sharedContent.get);

const bytesOf = (base64: string) => Uint8Array.from(atob(base64), (letter) => letter.charCodeAt(0));

export const receiveShared = (onChange: (content: Arrival) => void, host: PhoneAppHost = window) => {
  const app = host.ReactNativeWebView;
  if (!app) return () => undefined;
  const texts: string[] = [];
  const files: { name: string; mime: string; pieces: ReturnType<typeof bytesOf>[] }[] = [];
  let started = false;
  const hear = (event: Event) => {
    const part = (event as CustomEvent<SharedPart | undefined>).detail;
    if (part?.kind === "text") texts.push(part.text);
    if (part?.kind === "file") files.push({ name: part.name, mime: part.mime, pieces: [] });
    if (part?.kind === "chunk") files.at(-1)?.pieces.push(bytesOf(part.base64));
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

export const watchShares = () => {
  let stop = () => {};
  const look = () => {
    if (window.location.hash !== SHARE_HASH) return;
    window.history.replaceState(null, "", window.location.pathname + window.location.search);
    stop();
    stop = receiveShared((content) => set({ content, channelId: null }));
  };
  look();
  window.addEventListener("hashchange", look);
  return () => {
    stop();
    window.removeEventListener("hashchange", look);
  };
};
