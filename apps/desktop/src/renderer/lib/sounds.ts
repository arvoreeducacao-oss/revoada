import { APP_SOUNDS, MUSIC_ID, WELLNESS_KINDS, melodyOf, wellnessSoundPath, type AppSound, type Melody, type WellnessKind } from "@parrot/shared";
import { setContextSink } from "./devices";
import { limitedInput } from "./limiter";
import { getState } from "./store";

type HouseSound = { house: string };
type SoundFile = AppSound | Melody | HouseSound;

const SOUNDS_URL = window.PARROT_WEB ? `${location.origin}/ui-sounds` : "parrot-assets://ui-sounds";
const MASTER_GAIN = 0.5;

let context: AudioContext | null = null;
let awakeUntil = 0;
let suspendTimer: number | null = null;
let outputDeviceId: string | null = null;
let sinkReady: Promise<void> = Promise.resolve();
const encoded = new Map<string, Promise<ArrayBuffer>>();
const decoded = new Map<string, Promise<AudioBuffer>>();

const addressOf = (file: SoundFile) => (typeof file === "string" ? `${SOUNDS_URL}/${file}.mp3` : `${getState().serverUrl}${wellnessSoundPath(file.house)}`);

const IDLE_SUSPEND_MS = 5000;

const keepAwake = (ctx: AudioContext, seconds: number) => {
  if (ctx.state === "suspended") void ctx.resume();
  awakeUntil = Math.max(awakeUntil, Date.now() + seconds * 1000);
  if (suspendTimer !== null) clearTimeout(suspendTimer);
  suspendTimer = window.setTimeout(() => {
    suspendTimer = null;
    void ctx.suspend();
  }, awakeUntil - Date.now() + IDLE_SUSPEND_MS);
};

const audioContext = () => {
  if (!context) {
    context = new AudioContext();
    sinkReady = setContextSink(context, outputDeviceId);
    keepAwake(context, 0);
  }
  return context;
};

export const setSoundsOutput = (deviceId: string | null) => {
  outputDeviceId = deviceId;
  if (context) sinkReady = setContextSink(context, deviceId);
  return sinkReady;
};

export const soundsOutputSink = () => (context as (AudioContext & { sinkId?: string }) | null)?.sinkId ?? null;

const fetchSound = (file: SoundFile) => {
  const address = addressOf(file);
  const cached = encoded.get(address);
  if (cached) return cached;
  const task = fetch(address).then(async (response) => {
    if (!response.ok) throw new Error(`som ${address}: ${response.status}`);
    return response.arrayBuffer();
  });
  task.catch(() => encoded.delete(address));
  encoded.set(address, task);
  return task;
};

const decodeSound = (ctx: AudioContext, file: SoundFile) => {
  const address = addressOf(file);
  const cached = decoded.get(address);
  if (cached) return cached;
  const task = fetchSound(file).then((data) => ctx.decodeAudioData(data.slice(0)));
  task.catch(() => decoded.delete(address));
  decoded.set(address, task);
  return task;
};

export const preloadSounds = () => {
  const { wellnessSounds } = getState();
  const house = WELLNESS_KINDS.flatMap((kind) => wellnessSounds[kind]).map((sound) => ({ house: sound }));
  for (const file of [...APP_SOUNDS, ...house]) void fetchSound(file).catch(() => undefined);
};

export const playSound = (name: AppSound) => {
  void playFileToEnd(name);
};

export const playMelody = (moment: "enter" | "leave", userId: string) => {
  if (userId === MUSIC_ID) return;
  void playFileToEnd(melodyOf(moment, getState().users[userId]));
};

export const playWellnessReminderToEnd = (kind: WellnessKind, sound: string | null) => playFileToEnd(sound ? { house: sound } : kind);

const playFileToEnd = (file: SoundFile) => {
  const ctx = audioContext();
  return Promise.all([sinkReady, decodeSound(ctx, file)])
    .then(([, buffer]) => new Promise<void>((resolve) => schedule(ctx, buffer, resolve)))
    .catch((error) => {
      console.error(`som ${addressOf(file)} não tocou:`, error);
    });
};

const schedule = (ctx: AudioContext, buffer: AudioBuffer, onEnded?: () => void) => {
  keepAwake(ctx, buffer.duration);
  const master = ctx.createGain();
  master.gain.value = MASTER_GAIN;
  master.connect(limitedInput(ctx.destination));
  const source = ctx.createBufferSource();
  source.buffer = buffer;
  source.connect(master);
  source.onended = () => {
    source.disconnect();
    master.disconnect();
    onEnded?.();
  };
  source.start(ctx.currentTime + 0.01);
};
