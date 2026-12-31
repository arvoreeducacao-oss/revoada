import { LogLevel, setLogExtension } from "livekit-client";
import { VOICE_DIAG_BATCH_MAX, VOICE_DIAG_DETAIL_MAX, type VoiceDiagEntry } from "@parrot/shared";
import { sendEvent } from "./api";
import { getState as getAppState, subscribe as subscribeApp } from "./store";

const QUEUE_MAX = 100;
const FLUSH_DELAY_MS = 1000;
const LIVEKIT_INFO_PATTERN = /reconnect|resum|restart|disconnect|leave|quality|ice|signal|negotiat/i;
const LIVEKIT_REPEAT_WINDOW_MS = 30_000;

const queue: VoiceDiagEntry[] = [];
const lastSeenLivekit = new Map<string, number>();
let flushTimer: ReturnType<typeof setTimeout> | null = null;
let channelOf: () => string | null = () => null;

const flush = () => {
  flushTimer = null;
  if (!getAppState().wsConnected) return;
  while (queue.length) sendEvent({ type: "voiceDiag", entries: queue.splice(0, VOICE_DIAG_BATCH_MAX) });
};

const scheduleFlush = () => {
  flushTimer ??= setTimeout(flush, FLUSH_DELAY_MS);
};

const describe = (value: unknown) => {
  if (value === undefined) return undefined;
  if (typeof value === "string") return value;
  try {
    return JSON.stringify(value);
  } catch {
    return String(value);
  }
};

export const reportVoice = (event: string, detail?: unknown) => {
  const text = describe(detail);
  queue.push({ at: Date.now(), event, channelId: channelOf(), detail: text?.slice(0, VOICE_DIAG_DETAIL_MAX) });
  if (queue.length > QUEUE_MAX) queue.splice(0, queue.length - QUEUE_MAX);
  scheduleFlush();
};

const shouldForwardLivekit = (level: LogLevel, msg: string) => {
  if (level < LogLevel.info) return false;
  if (level === LogLevel.info && !LIVEKIT_INFO_PATTERN.test(msg)) return false;
  const now = Date.now();
  const last = lastSeenLivekit.get(msg);
  if (last !== undefined && now - last < LIVEKIT_REPEAT_WINDOW_MS) return false;
  lastSeenLivekit.set(msg, now);
  return true;
};

export const startVoiceDiagnostics = (currentChannel: () => string | null) => {
  channelOf = currentChannel;
  setLogExtension((level, msg, context) => {
    if (!shouldForwardLivekit(level, msg)) return;
    reportVoice(`livekit:${LogLevel[level]}`, context ? `${msg} ${describe(context)}` : msg);
  });
  let wasConnected = getAppState().wsConnected;
  subscribeApp(() => {
    const connected = getAppState().wsConnected;
    if (connected && !wasConnected) scheduleFlush();
    if (!connected && wasConnected) reportVoice("parrot-socket-closed");
    wasConnected = connected;
  });
};
