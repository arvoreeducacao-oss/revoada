import { useSyncExternalStore } from "react";
import { STORE_GAME_RECORDING_MAX_MS } from "@parrot/shared";
import { startRecording } from "../recording";
import { showNotice } from "../rooms";
import { getVoiceState, voice } from "../voice";

const ALLOWED_KEY = "revoada.game-mic";
const SAMPLE_EVERY_MS = 50;
const MIN_MS = 200;

export type GameMicPhase = "idle" | "asking" | "recording";
export type GameMicSample = { ms: number; level: number };

let phase: GameMicPhase = "idle";
let answer: ((allowed: boolean) => void) | null = null;
let finish: (() => void) | null = null;
const listeners = new Set<() => void>();

const setPhase = (next: GameMicPhase) => {
  phase = next;
  listeners.forEach((listener) => listener());
};

const allowedPlaces = (): string[] => {
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(ALLOWED_KEY) ?? "[]");
    return Array.isArray(saved) ? (saved as string[]) : [];
  } catch {
    return [];
  }
};

const askPerson = async (place: string) => {
  if (allowedPlaces().includes(place)) return true;
  setPhase("asking");
  const allowed = await new Promise<boolean>((resolve) => {
    answer = resolve;
  });
  answer = null;
  if (allowed) localStorage.setItem(ALLOWED_KEY, JSON.stringify([...allowedPlaces(), place]));
  return allowed;
};

const recordNow = async (ms: number, onSample: (sample: GameMicSample) => void) => {
  const finished = new Promise<void>((resolve) => {
    finish = resolve;
  });
  setPhase("recording");
  const roomMicWasOn = getVoiceState().micEnabled;
  if (roomMicWasOn) await voice.setMicEnabled(false, { silent: true });
  let sampling: ReturnType<typeof setInterval> | undefined;
  try {
    const recording = await startRecording(ms, () => finish?.());
    sampling = setInterval(() => onSample({ ms: recording.elapsedMs(), level: recording.level() }), SAMPLE_EVERY_MS);
    await finished;
    return await recording.stop();
  } catch {
    showNotice({ tone: "error", text: "Não deu para gravar: confira o microfone nas configurações." });
    return null;
  } finally {
    clearInterval(sampling);
    finish = null;
    if (roomMicWasOn && getVoiceState().channelId && !getVoiceState().micEnabled) await voice.setMicEnabled(true, { silent: true });
  }
};

export const useGameMic = () =>
  useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    () => phase,
  );

export const gameMic = {
  async record(place: string, ms: number, onSample: (sample: GameMicSample) => void) {
    if (phase !== "idle") return null;
    try {
      const limit = Math.min(Math.max(Number(ms) || 0, MIN_MS), STORE_GAME_RECORDING_MAX_MS);
      return (await askPerson(place)) ? await recordNow(limit, onSample) : null;
    } finally {
      setPhase("idle");
    }
  },
  answer(allowed: boolean) {
    answer?.(allowed);
  },
  stop() {
    answer?.(false);
    finish?.();
  },
};
