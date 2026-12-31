import { useSyncExternalStore } from "react";
import { AUDIO_EXT_BY_MIME, type Sound } from "@parrot/shared";
import { api, loadSounds } from "./api";
import { getState } from "./store";
import { setContextSink } from "./devices";
import { limitedInput } from "./limiter";
import { gainOfPercent } from "./volume";

const GLOBAL_VOLUME_KEY = "parrot.soundboard.volume";
const MUTED_KEY = "parrot.soundboard.muted";
const FAVORITES_KEY = "parrot.soundboard.favorites";
const RECENTS_KEY = "parrot.soundboard.recents";
const RECENTS_MAX = 12;
const MONITOR_RAMP_SECONDS = 0.01;
const DECODED_CACHE_BYTES = 64 * 1024 * 1024;

export const SOUNDBOARD_TRACK_NAME = "soundboard";

interface BoardState {
  globalVolume: number;
  muted: boolean;
  playing: Record<string, number>;
  loading: Record<string, boolean>;
  favorites: string[];
  recents: string[];
}

const loadIds = (key: string): string[] => {
  try {
    const parsed = JSON.parse(localStorage.getItem(key) ?? "[]") as unknown;
    return Array.isArray(parsed) ? parsed.filter((id): id is string => typeof id === "string") : [];
  } catch {
    return [];
  }
};
const saveIds = (key: string, ids: string[]) => {
  try {
    localStorage.setItem(key, JSON.stringify(ids));
  } catch {}
};

let state: BoardState = { globalVolume: Number(localStorage.getItem(GLOBAL_VOLUME_KEY) ?? 100), muted: localStorage.getItem(MUTED_KEY) === "1", playing: {}, loading: {}, favorites: loadIds(FAVORITES_KEY), recents: loadIds(RECENTS_KEY) };
const listeners = new Set<() => void>();
const patch = (next: Partial<BoardState>) => {
  state = { ...state, ...next };
  listeners.forEach((l) => l());
};
export const subscribeSoundboard = (listener: () => void) => {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
};
export const useSoundboard = () => useSyncExternalStore(subscribeSoundboard, () => state);

const decoded = new Map<string, AudioBuffer>();
let decodedBytes = 0;
const pending = new Map<string, Promise<AudioBuffer>>();
const warmedFiles = new Set<string>();

const bytesOf = (buffer: AudioBuffer) => buffer.length * buffer.numberOfChannels * Float32Array.BYTES_PER_ELEMENT;

const forgetDecoded = (id: string) => {
  const buffer = decoded.get(id);
  if (!buffer) return;
  decoded.delete(id);
  decodedBytes -= bytesOf(buffer);
};

const rememberDecoded = (id: string, buffer: AudioBuffer) => {
  forgetDecoded(id);
  if (bytesOf(buffer) > DECODED_CACHE_BYTES) return;
  decoded.set(id, buffer);
  decodedBytes += bytesOf(buffer);
  for (const [oldestId] of decoded) {
    if (decodedBytes <= DECODED_CACHE_BYTES) break;
    forgetDecoded(oldestId);
  }
};

const recallDecoded = (id: string) => {
  const buffer = decoded.get(id);
  if (!buffer) return null;
  decoded.delete(id);
  decoded.set(id, buffer);
  return buffer;
};

let context: AudioContext | null = null;
let monitorEnabled = true;
export const setSoundboardMonitor = (enabled: boolean) => {
  monitorEnabled = enabled;
  applyMonitorGain();
};
export const isSoundboardMonitorEnabled = () => monitorEnabled;
export const soundboardListenGain = () => (state.muted ? 0 : gainOfPercent(state.globalVolume));
const monitorBuses = new WeakMap<AudioContext, GainNode>();
const monitorGain = () => (monitorEnabled ? soundboardListenGain() : 0);
const monitorBus = (ctx: AudioContext) => {
  const existing = monitorBuses.get(ctx);
  if (existing) return existing;
  const bus = new GainNode(ctx, { gain: monitorGain() });
  bus.connect(limitedInput(ctx.destination));
  monitorBuses.set(ctx, bus);
  return bus;
};
const applyMonitorGain = () => {
  if (context) monitorBus(context).gain.setTargetAtTime(monitorGain(), context.currentTime, MONITOR_RAMP_SECONDS);
};
let destination: MediaStreamAudioDestinationNode | null = null;
let silenceKeepAlive: ConstantSourceNode | null = null;
let outputDeviceId: string | null = null;
let sinkReady: Promise<void> = Promise.resolve();

const keepTrackFlowing = (audioContext: AudioContext, target: MediaStreamAudioDestinationNode) => {
  silenceKeepAlive?.stop();
  silenceKeepAlive?.disconnect();
  silenceKeepAlive = new ConstantSourceNode(audioContext, { offset: 0 });
  silenceKeepAlive.connect(target);
  silenceKeepAlive.start();
};

export const attachSoundboard = (audioContext: AudioContext) => {
  context = audioContext;
  destination = audioContext.createMediaStreamDestination();
  keepTrackFlowing(audioContext, destination);
  sinkReady = setContextSink(audioContext, outputDeviceId);
  return destination;
};

export const setSoundboardOutput = (deviceId: string | null) => {
  outputDeviceId = deviceId;
  if (context) sinkReady = setContextSink(context, deviceId);
  return sinkReady;
};

export const soundboardOutputSink = () => (context as (AudioContext & { sinkId?: string }) | null)?.sinkId ?? null;

export const soundboardTrack = () => destination?.stream.getAudioTracks()[0] ?? null;

const contextOrCreate = () => {
  if (!context) attachSoundboard(new AudioContext({ sampleRate: 48000, latencyHint: "interactive" }));
  return context!;
};

export const decodeFile = async (file: File) => {
  const ctx = contextOrCreate();
  return ctx.decodeAudioData(await file.arrayBuffer());
};

const fetchSoundFile = async (id: string) => {
  const { token } = getState();
  const response = await fetch(api.soundFileUrl(id), { headers: token ? { authorization: `Bearer ${token}` } : {} });
  if (!response.ok) throw new Error(`som ${id}: ${response.status}`);
  return response.arrayBuffer();
};

export const preloadSound = async (id: string): Promise<AudioBuffer> => {
  const cached = recallDecoded(id);
  if (cached) return cached;
  const inFlight = pending.get(id);
  if (inFlight) return inFlight;
  const task = (async () => {
    patch({ loading: { ...state.loading, [id]: true } });
    try {
      const buffer = await contextOrCreate().decodeAudioData(await fetchSoundFile(id));
      warmedFiles.add(id);
      rememberDecoded(id, buffer);
      return buffer;
    } finally {
      pending.delete(id);
      const { [id]: _done, ...rest } = state.loading;
      patch({ loading: rest });
    }
  })();
  pending.set(id, task);
  return task;
};

export const preloadAll = async () => {
  const sounds = getState().soundsLoaded ? getState().sounds : await loadSounds();
  const cold = sounds.filter((s) => !warmedFiles.has(s.id));
  await Promise.allSettled(cold.map(async (s) => {
    await fetchSoundFile(s.id);
    warmedFiles.add(s.id);
  }));
};

export const downloadSound = async (sound: Sound) => {
  const { token } = getState();
  const response = await fetch(api.soundFileUrl(sound.id), { headers: token ? { authorization: `Bearer ${token}` } : {} });
  if (!response.ok) throw new Error(`Não consegui baixar ${sound.name}.`);
  const url = URL.createObjectURL(await response.blob());
  const link = document.createElement("a");
  link.href = url;
  link.download = `${sound.name.replace(/[\\/:*?"<>|]+/g, "_").trim() || "som"}.${AUDIO_EXT_BY_MIME[sound.mime] ?? "audio"}`;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
};

export const forgetSound = (id: string) => {
  forgetDecoded(id);
  warmedFiles.delete(id);
  if (state.favorites.includes(id) || state.recents.includes(id)) {
    const favorites = state.favorites.filter((f) => f !== id);
    const recents = state.recents.filter((r) => r !== id);
    saveIds(FAVORITES_KEY, favorites);
    saveIds(RECENTS_KEY, recents);
    patch({ favorites, recents });
  }
};

export const toggleFavorite = (id: string) => {
  const favorites = state.favorites.includes(id) ? state.favorites.filter((f) => f !== id) : [...state.favorites, id];
  saveIds(FAVORITES_KEY, favorites);
  patch({ favorites });
};

const noteRecent = (id: string) => {
  const recents = [id, ...state.recents.filter((r) => r !== id)].slice(0, RECENTS_MAX);
  saveIds(RECENTS_KEY, recents);
  patch({ recents });
};

export const setGlobalVolume = (volume: number) => {
  const clamped = Math.min(100, Math.max(0, Math.round(volume)));
  localStorage.setItem(GLOBAL_VOLUME_KEY, String(clamped));
  patch({ globalVolume: clamped });
  applyMonitorGain();
};

export const setSoundboardMuted = (muted: boolean) => {
  localStorage.setItem(MUTED_KEY, muted ? "1" : "0");
  patch({ muted });
  applyMonitorGain();
};

const activeSources = new Map<string, AudioBufferSourceNode[]>();

interface Playback {
  key: string;
  buffer: AudioBuffer;
  volume: number;
  options: { transmit: boolean; monitor: boolean };
  offset: number;
  startedAt: number | null;
}

const playbacks = new WeakMap<AudioBufferSourceNode, Playback>();
const stoppedToResume = new WeakSet<AudioBufferSourceNode>();
let playGeneration = 0;

const startPlayback = (key: string, buffer: AudioBuffer, volume: number, options: { transmit: boolean; monitor: boolean }, offset: number, countAsNew: boolean) => {
  const ctx = contextOrCreate();
  if (ctx.state === "suspended") void ctx.resume();
  const source = ctx.createBufferSource();
  source.buffer = buffer;
  const gain = ctx.createGain();
  gain.gain.value = volume / 100;
  source.connect(gain);
  if (options.transmit && destination) gain.connect(limitedInput(destination));
  if (options.monitor) gain.connect(monitorBus(ctx));
  const list = activeSources.get(key) ?? [];
  list.push(source);
  activeSources.set(key, list);
  playbacks.set(source, { key, buffer, volume, options, offset, startedAt: null });
  if (countAsNew) patch({ playing: { ...state.playing, [key]: (state.playing[key] ?? 0) + 1 } });
  source.onended = () => {
    const remaining = (activeSources.get(key) ?? []).filter((s) => s !== source);
    activeSources.set(key, remaining);
    if (stoppedToResume.has(source)) return;
    const left = Math.max(0, (state.playing[key] ?? 1) - 1);
    const { [key]: _old, ...rest } = state.playing;
    patch({ playing: left > 0 ? { ...rest, [key]: left } : rest });
  };
  void sinkReady.then(() => {
    if (!activeSources.get(key)?.includes(source)) return;
    const playback = playbacks.get(source);
    if (playback) playback.startedAt = ctx.currentTime;
    source.start(0, offset);
  });
  return source;
};

export const playBuffer = (id: string, buffer: AudioBuffer, volume: number, options: { transmit: boolean; monitor: boolean }) => startPlayback(id, buffer, volume, options, 0, true);

export const pauseMusic = () => {
  const ctx = context;
  if (!ctx) return () => {};
  const generation = playGeneration;
  const held: Playback[] = [];
  for (const [key, list] of activeSources) {
    for (const source of list) {
      const playback = playbacks.get(source);
      if (!playback || playback.startedAt === null) continue;
      const offset = playback.offset + Math.max(0, ctx.currentTime - playback.startedAt);
      if (offset >= playback.buffer.duration - 0.05) continue;
      held.push({ ...playback, key, offset });
      stoppedToResume.add(source);
      try {
        source.stop();
      } catch {
        /* já parou */
      }
    }
  }
  if (held.length === 0) return () => {};
  return () => {
    if (generation !== playGeneration) return;
    for (const playback of held) startPlayback(playback.key, playback.buffer, playback.volume, playback.options, playback.offset, false);
  };
};

const stopKey = (key: string) => {
  playGeneration += 1;
  const list = activeSources.get(key) ?? [];
  for (const source of list) {
    try {
      source.stop();
    } catch {
      /* já parou */
    }
  }
  activeSources.delete(key);
};

export const stopSound = (id: string) => {
  stopKey(id);
  stopKey(`preview:${id}`);
  const { [id]: _shared, [`preview:${id}`]: _preview, ...rest } = state.playing;
  patch({ playing: rest });
};

export const isSoundPlaying = (playing: Record<string, number>, id: string) => Boolean(playing[id] || playing[`preview:${id}`]);

export const stopAll = () => {
  playGeneration += 1;
  activeSources.forEach((list) => list.forEach((s) => { try { s.stop(); } catch { /* já parou */ } }));
  activeSources.clear();
  patch({ playing: {} });
};

export const playEntranceSound = async (channelId: string) => {
  const sound = getState().entranceSound;
  if (!sound) return;
  const buffer = await preloadSound(sound.id);
  playBuffer(sound.id, buffer, sound.volume, { transmit: true, monitor: true });
  void api.playSound(sound.id, channelId, true).catch(() => undefined);
};

export const playSoundEverywhere = async (id: string, channelId: string | null) => {
  const sound = getState().sounds.find((s) => s.id === id);
  if (!sound) return;
  const buffer = await preloadSound(id);
  playBuffer(id, buffer, sound.volume, { transmit: Boolean(channelId), monitor: true });
  noteRecent(id);
  if (channelId) void api.playSound(id, channelId).catch(() => undefined);
};

export const playScheduledSound = async (id: string) => {
  const sound = getState().sounds.find((s) => s.id === id);
  const buffer = await preloadSound(id);
  playBuffer(id, buffer, sound?.volume ?? 100, { transmit: false, monitor: true });
  return sound ?? null;
};

export const previewSound = async (id: string) => {
  const sound = getState().sounds.find((s) => s.id === id);
  if (!sound) return;
  const buffer = await preloadSound(id);
  playBuffer(`preview:${id}`, buffer, sound.volume, { transmit: false, monitor: true });
};
