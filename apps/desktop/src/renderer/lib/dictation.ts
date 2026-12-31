import { useSyncExternalStore } from "react";
import { onDictationEvent } from "./api";
import { getVoiceState, voice } from "./voice";

const STORAGE_KEY = "parrot.muteWhileDictating";

let enabled = (() => {
  try {
    return localStorage.getItem(STORAGE_KEY) !== "0";
  } catch {
    return true;
  }
})();
let mutedByDictation = false;
let watched = false;
let heard = false;
let heardUntil: ReturnType<typeof setTimeout> | null = null;
let dictating = false;

const REMOTE_DICTATION_MS = 30_000;
const listeners = new Set<() => void>();

export const useMuteWhileDictating = () => useSyncExternalStore((l) => (listeners.add(l), () => listeners.delete(l)), () => enabled);

const applyDictation = (active: boolean) => {
  const state = getVoiceState();
  if (active) {
    if (!enabled || !state.channelId || !state.micEnabled) return;
    mutedByDictation = true;
    void voice.setMicEnabled(false, { silent: true });
    return;
  }
  if (!mutedByDictation) return;
  mutedByDictation = false;
  if (state.channelId && !state.micEnabled && !state.deafened) void voice.setMicEnabled(true, { silent: true });
};

export const setMuteWhileDictating = (next: boolean) => {
  enabled = next;
  try {
    localStorage.setItem(STORAGE_KEY, next ? "1" : "0");
  } catch {}
  void window.parrot.watchDictation(next);
  if (!next) applyDictation(false);
  listeners.forEach((l) => l());
};

const settle = () => {
  const now = watched || heard;
  if (now === dictating) return;
  dictating = now;
  applyDictation(now);
};

const hearDictation = (listening: boolean) => {
  if (heardUntil) clearTimeout(heardUntil);
  heardUntil = listening ? setTimeout(() => hearDictation(false), REMOTE_DICTATION_MS) : null;
  heard = listening;
  if (listening && dictating && !mutedByDictation) applyDictation(true);
  settle();
};

export const startDictationWatch = () => {
  const off = window.parrot.onDictation((active) => {
    watched = active;
    settle();
  });
  const offHeard = onDictationEvent(hearDictation);
  void window.parrot.watchDictation(enabled);
  return () => {
    off();
    offHeard();
    void window.parrot.watchDictation(false);
  };
};
