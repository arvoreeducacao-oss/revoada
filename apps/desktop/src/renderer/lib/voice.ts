import type { CaptureSource } from "../../preload/index";
import { useSyncExternalStore } from "react";
import { AudioPresets, ConnectionQuality, DisconnectReason, LocalAudioTrack, Room, createLocalAudioTrack, RoomEvent, Track, type LocalVideoTrack, type TrackPublishOptions, type RemoteAudioTrack, type RemoteParticipant, type LocalParticipant, type Participant, type RemoteTrack, type TrackPublication } from "livekit-client";
import { MUSIC_ID, SCREEN_SHARE_QUALITIES, type ScreenShareQuality } from "@parrot/shared";
import { api, sendEvent } from "./api";
import { getState as getAppState, subscribe as subscribeApp } from "./store";
import { playMelody, playSound, preloadSounds, setSoundsOutput, soundsOutputSink } from "./sounds";
import { NOISE_STRENGTH, createNoiseProcessor, micCaptureOptions, noiseSuppressionReadyWithin, warmUpNoiseSuppression, type NoiseProcessor } from "./noise";
import { attachSoundboard, isSoundboardMonitorEnabled, playEntranceSound, preloadAll, setSoundboardMonitor, setSoundboardOutput, soundboardListenGain, soundboardOutputSink, soundboardTrack, stopAll, subscribeSoundboard, SOUNDBOARD_TRACK_NAME } from "./soundboard";
import { cameraConstraint, isSystemDefault, listDevices, onDevicesChanged, physicalDevices, refreshDevices, type DeviceKind, type DeviceLists, type DeviceOption } from "./devices";
import { speakingOf, startSpeakingMeter, stopSpeakingMeter } from "./speaking";
import { gainOfPercent } from "./volume";
import { createAudioElements } from "./audio-elements";
import { installVideoCodecPreferences } from "./codec-preferences";
import { reportVoice, startVoiceDiagnostics } from "./voice-diagnostics";
import { layoutSpatial, placeByHand, sanitizeArrangement, sanitizeBlend, sanitizeRoomSize, sanitizeSavedPositions, type SpatialArrangement, type SpatialPoint } from "./spatial";
import { calibrateSpatial, createSpatialVoice, describeSpatialVoice, placeSpatialVoice, tuneSpatialVoice, unwireSpatialVoice, wireSpatialVoice, type SpatialMix, type SpatialVoice } from "./spatial-voice";

export type ContentHint = "detail" | "motion";

export interface ScreenSourceInfo {
  id: string;
  name: string;
  kind: "screen" | "window";
}

export interface ScreenAudioSupport {
  supported: boolean;
  reason: string | null;
  note: string | null;
}

export interface VoiceTile {
  identity: string;
  name: string;
  isLocal: boolean;
  speaking: boolean;
  micEnabled: boolean;
  cameraTrack: Track | null;
  screenTrack: Track | null;
  screenAudio: boolean;
}

export interface AudioSettings {
  noiseSuppression: boolean;
  noiseStrength: number;
  micId: string | null;
  speakerId: string | null;
  cameraId: string | null;
}

export interface VoiceState {
  audio: AudioSettings;
  channelId: string | null;
  status: "idle" | "connecting" | "connected" | "reconnecting";
  micEnabled: boolean;
  cameraEnabled: boolean;
  screenEnabled: boolean;
  deafened: boolean;
  micBeforeDeafen: boolean | null;
  handRaised: boolean;
  screenQuality: ScreenShareQuality;
  contentHint: ContentHint;
  screenAudio: boolean;
  screenAudioSupport: ScreenAudioSupport;
  screenAudioLive: boolean;
  screenSource: ScreenSourceInfo | null;
  screenPickerOpen: boolean;
  tiles: VoiceTile[];
  error: string | null;
  participantVolumes: Record<string, number>;
  locallyMuted: Record<string, boolean>;
  screenVolumes: Record<string, number>;
  screenMuted: Record<string, boolean>;
  watchingMusic: boolean;
  musicVideoLive: boolean;
  micDeviceId: string | null;
  cameraDeviceId: string | null;
  spatialEnabled: boolean;
  spatialPositions: Record<string, SpatialPoint>;
  spatialBlend: number;
  spatialRoomSize: number;
  spatialArrangement: SpatialArrangement;
}

const AUDIO_SETTINGS_KEY = "parrot.audio";
const DEFAULT_AUDIO: AudioSettings = { noiseSuppression: true, noiseStrength: NOISE_STRENGTH.default, micId: null, speakerId: null, cameraId: null };
const loadAudioSettings = (): AudioSettings => {
  try {
    return { ...DEFAULT_AUDIO, ...JSON.parse(localStorage.getItem(AUDIO_SETTINGS_KEY) ?? "{}") };
  } catch {
    return DEFAULT_AUDIO;
  }
};

interface ScreenPreferences {
  qualityId: string;
  contentHint: ContentHint;
  audio: boolean;
}

const SCREEN_SETTINGS_KEY = "parrot.screen";
const loadScreenPreferences = (): ScreenPreferences => {
  const fallback: ScreenPreferences = { qualityId: SCREEN_SHARE_QUALITIES[2]!.id, contentHint: "detail", audio: true };
  try {
    return { ...fallback, ...JSON.parse(localStorage.getItem(SCREEN_SETTINGS_KEY) ?? "{}") };
  } catch {
    return fallback;
  }
};
const screenPreferences = loadScreenPreferences();

interface ParticipantPreferences {
  volumes: Record<string, number>;
  muted: Record<string, boolean>;
  screenVolumes: Record<string, number>;
  screenMuted: Record<string, boolean>;
}

const PARTICIPANT_SETTINGS_KEY = "parrot.participants";
const loadParticipantPreferences = (): ParticipantPreferences => {
  try {
    const stored = JSON.parse(localStorage.getItem(PARTICIPANT_SETTINGS_KEY) ?? "{}");
    return { volumes: stored.volumes ?? {}, muted: stored.muted ?? {}, screenVolumes: stored.screenVolumes ?? {}, screenMuted: stored.screenMuted ?? {} };
  } catch {
    return { volumes: {}, muted: {}, screenVolumes: {}, screenMuted: {} };
  }
};
const changedVolumes = (volumes: Record<string, number>) => Object.fromEntries(Object.entries(volumes).filter(([, volume]) => volume !== 100));
const mutedOnly = (muted: Record<string, boolean>) => Object.fromEntries(Object.entries(muted).filter(([, isMuted]) => isMuted));
const saveParticipantPreferences = () => {
  localStorage.setItem(
    PARTICIPANT_SETTINGS_KEY,
    JSON.stringify({ volumes: changedVolumes(state.participantVolumes), muted: mutedOnly(state.locallyMuted), screenVolumes: changedVolumes(state.screenVolumes), screenMuted: mutedOnly(state.screenMuted) }),
  );
};
const participantPreferences = loadParticipantPreferences();

interface SpatialPreferences {
  enabled: boolean;
  positions: Record<string, SpatialPoint>;
  blend: number;
  roomSize: number;
  arrangement: SpatialArrangement;
}

const SPATIAL_SETTINGS_KEY = "parrot.spatial";
const loadSpatialPreferences = (): SpatialPreferences => {
  try {
    const stored = JSON.parse(localStorage.getItem(SPATIAL_SETTINGS_KEY) ?? "{}");
    return { enabled: stored.enabled === true, positions: sanitizeSavedPositions(stored.positions), blend: sanitizeBlend(stored.blend), roomSize: sanitizeRoomSize(stored.roomSize), arrangement: sanitizeArrangement(stored.arrangement) };
  } catch {
    return { enabled: false, positions: {}, blend: sanitizeBlend(null), roomSize: sanitizeRoomSize(null), arrangement: sanitizeArrangement(null) };
  }
};
const saveSpatialPreferences = () => {
  localStorage.setItem(SPATIAL_SETTINGS_KEY, JSON.stringify({ enabled: state.spatialEnabled, positions: state.spatialPositions, blend: state.spatialBlend, roomSize: state.spatialRoomSize, arrangement: state.spatialArrangement }));
};
const spatialPreferences = loadSpatialPreferences();

let state: VoiceState = {
  audio: loadAudioSettings(),
  channelId: null,
  status: "idle",
  micEnabled: true,
  cameraEnabled: false,
  screenEnabled: false,
  deafened: false,
  micBeforeDeafen: null,
  handRaised: false,
  screenQuality: SCREEN_SHARE_QUALITIES.find((q) => q.id === screenPreferences.qualityId) ?? SCREEN_SHARE_QUALITIES[2]!,
  contentHint: screenPreferences.contentHint,
  screenAudio: screenPreferences.audio,
  screenAudioSupport: { supported: false, reason: null, note: null },
  screenAudioLive: false,
  screenSource: null,
  screenPickerOpen: false,
  tiles: [],
  error: null,
  participantVolumes: participantPreferences.volumes,
  locallyMuted: participantPreferences.muted,
  screenVolumes: participantPreferences.screenVolumes,
  screenMuted: participantPreferences.screenMuted,
  watchingMusic: false,
  musicVideoLive: false,
  micDeviceId: null,
  cameraDeviceId: null,
  spatialEnabled: spatialPreferences.enabled,
  spatialPositions: spatialPreferences.positions,
  spatialBlend: spatialPreferences.blend,
  spatialRoomSize: spatialPreferences.roomSize,
  spatialArrangement: spatialPreferences.arrangement,
};

const INAUDIBLE_GAIN = 0.0001;
const audibleGain = (percent: number) => Math.max(INAUDIBLE_GAIN, gainOfPercent(percent));
const silencedForEveryTrack = (identity: string) => state.deafened || (state.musicVideoLive && identity === MUSIC_ID);
const effectiveVolume = (identity: string) => (silencedForEveryTrack(identity) || state.locallyMuted[identity] ? INAUDIBLE_GAIN : audibleGain(state.participantVolumes[identity] ?? 100));
const effectiveScreenVolume = (identity: string) => (silencedForEveryTrack(identity) || state.screenMuted[identity] ? INAUDIBLE_GAIN : audibleGain(state.screenVolumes[identity] ?? 100));
const trackGains = new WeakMap<RemoteAudioTrack, GainNode>();
const spatialVoices = new WeakMap<RemoteAudioTrack, SpatialVoice>();
const spatialTracks = new WeakSet<RemoteAudioTrack>();
const spatialMix = (): SpatialMix => ({ blend: state.spatialBlend, roomSize: state.spatialRoomSize });

const spatialOrder = () => state.tiles.filter((tile) => !tile.isLocal).map((tile) => tile.identity);
const spatialLayout = () => layoutSpatial(spatialOrder(), state.spatialPositions, state.spatialArrangement);

const spatialVoiceFor = (context: AudioContext, track: RemoteAudioTrack, point: SpatialPoint) => {
  const existing = spatialVoices.get(track);
  if (existing) {
    placeSpatialVoice(context, existing, point, true);
    return existing;
  }
  const created = createSpatialVoice(context, spatialMix(), point);
  spatialVoices.set(track, created);
  return created;
};

const forEachSpatialVoice = (run: (voice: SpatialVoice) => void) =>
  room?.remoteParticipants.forEach((participant) => {
    for (const publication of participant.audioTrackPublications.values()) {
      const track = publication.track as RemoteAudioTrack | undefined;
      const spatial = track && spatialTracks.has(track) ? spatialVoices.get(track) : undefined;
      if (spatial) run(spatial);
    }
  });

const retuneSpatialVoices = () => {
  const context = audioContext;
  if (context) forEachSpatialVoice((spatial) => tuneSpatialVoice(context, spatial, spatialMix(), true));
};

const calibrateSpatialVoices = () => {
  if (audioContext && state.spatialEnabled) void calibrateSpatial(audioContext.sampleRate).then(retuneSpatialVoices);
};

const setTrackChain = (track: RemoteAudioTrack, gain: number, point: SpatialPoint | null) => {
  if (!audioContext) return track.setVolume(gain);
  let node = trackGains.get(track);
  const fresh = !node;
  if (!node) {
    node = audioContext.createGain();
    trackGains.set(track, node);
  }
  node.gain.value = gain;
  const spatial = point ? spatialVoiceFor(audioContext, track, point) : null;
  if (!fresh && Boolean(spatial) === spatialTracks.has(track)) return;
  node.disconnect();
  const previous = spatialVoices.get(track);
  if (previous) unwireSpatialVoice(previous);
  if (spatial) spatialTracks.add(track);
  else spatialTracks.delete(track);
  track.setWebAudioPlugins(spatial ? wireSpatialVoice(node, spatial) : [node]);
};

const applyParticipantVolume = (participant: RemoteParticipant) => {
  const volume = effectiveVolume(participant.identity);
  const boardVolume = Math.max(INAUDIBLE_GAIN, volume * soundboardListenGain());
  const screenVolume = effectiveScreenVolume(participant.identity);
  const voicePoint = state.spatialEnabled ? spatialLayout()[participant.identity] ?? null : null;
  const gainOfPublication = (publication: TrackPublication) => {
    if (publication.source === Track.Source.ScreenShareAudio) return screenVolume;
    return publication.trackName === SOUNDBOARD_TRACK_NAME ? boardVolume : volume;
  };
  for (const publication of participant.audioTrackPublications.values()) {
    const track = publication.track;
    if (track && track.kind === Track.Kind.Audio) setTrackChain(track as RemoteAudioTrack, gainOfPublication(publication), publication.source === Track.Source.Microphone ? voicePoint : null);
  }
};

const applySpatialLayout = () => {
  if (!state.spatialEnabled || !room) return;
  room.remoteParticipants.forEach((participant) => applyParticipantVolume(participant));
};

const applyAllVolumes = () => {
  audioElements.forEach((el) => (el.muted = state.deafened));
  room?.remoteParticipants.forEach(applyParticipantVolume);
};

const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());
const patch = (next: Partial<VoiceState>) => {
  state = { ...state, ...next };
  emit();
};
export const useVoiceState = () => useSyncExternalStore((l) => (listeners.add(l), () => listeners.delete(l)), () => state);
export const subscribeVoice = (listener: () => void) => {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
};
export const getVoiceState = () => state;
export const canShareScreen = typeof navigator.mediaDevices?.getDisplayMedia === "function";

const preferredCodec = navigator.platform.startsWith("Mac") ? "h264" : "vp8";
let room: Room | null = null;

let noiseProcessor: NoiseProcessor | null = null;
let audioContext: AudioContext | null = null;
const audioElements = createAudioElements<HTMLMediaElement>(document.body);

const trackOf = (participant: Participant, source: Track.Source): Track | null => {
  const publication = participant.getTrackPublication(source);
  if (!publication || publication.isMuted) return null;
  return publication.track ?? null;
};

const tileOf = (participant: Participant, isLocal: boolean): VoiceTile => ({
  identity: participant.identity,
  name: participant.name || participant.identity,
  isLocal,
  speaking: speakingOf(participant.identity) ?? participant.isSpeaking,
  micEnabled: participant.isMicrophoneEnabled,
  cameraTrack: trackOf(participant, Track.Source.Camera),
  screenTrack: trackOf(participant, Track.Source.ScreenShare),
  screenAudio: trackOf(participant, Track.Source.ScreenShareAudio) !== null,
});

const micTracksOf = (current: Room): [string, MediaStreamTrack | null][] => {
  const local = current.localParticipant;
  const localTrack = local.isMicrophoneEnabled ? trackOf(local, Track.Source.Microphone)?.mediaStreamTrack ?? null : null;
  return [[local.identity, localTrack], ...[...current.remoteParticipants.values()].map((p): [string, MediaStreamTrack | null] => [p.identity, trackOf(p, Track.Source.Microphone)?.mediaStreamTrack ?? null])];
};

const sourceDeviceId = (participant: LocalParticipant, source: Track.Source) => participant.getTrackPublication(source)?.track?.getSourceTrackSettings().deviceId ?? null;

interface VoiceStateEvent {
  channelId: string | null;
  muted: boolean;
  deafened: boolean;
  camera: boolean;
  screen: boolean;
  handRaised: boolean;
}

let lastVoiceState = "";
const sendVoiceState = (next: VoiceStateEvent) => {
  const key = JSON.stringify(next);
  if (key === lastVoiceState) return;
  lastVoiceState = key;
  sendEvent({ type: "voiceState", ...next });
};

const snapshot = () => {
  if (!room) return patch({ tiles: [] });
  const local = room.localParticipant;
  const tiles = [tileOf(local, true), ...[...room.remoteParticipants.values()].map((p) => tileOf(p, false))];
  const screenEnabled = local.isScreenShareEnabled;
  const screenAudioLive = Boolean(local.getTrackPublication(Track.Source.ScreenShareAudio)?.track);
  patch({ tiles, cameraEnabled: local.isCameraEnabled, screenEnabled, screenAudioLive, screenSource: screenEnabled ? state.screenSource : null, micDeviceId: sourceDeviceId(local, Track.Source.Microphone), cameraDeviceId: sourceDeviceId(local, Track.Source.Camera) });
  applySpatialLayout();
  sendVoiceState({ channelId: state.channelId, muted: !local.isMicrophoneEnabled, deafened: state.deafened, camera: local.isCameraEnabled, screen: local.isScreenShareEnabled, handRaised: state.handRaised });
};

const attachAudio = (track: RemoteTrack, publication: TrackPublication, participant: RemoteParticipant) => {
  if (track.kind !== Track.Kind.Audio) return;
  applyParticipantVolume(participant);
  const element = audioElements.attach(publication.trackSid, track);
  element.muted = state.deafened;
};

const detachAudio = (track: RemoteTrack, publication: TrackPublication) => {
  if (track.kind !== Track.Kind.Audio) return;
  audioElements.detach(publication.trackSid, track);
};

const localMicTrack = (): LocalAudioTrack | null => {
  const track = room?.localParticipant.getTrackPublication(Track.Source.Microphone)?.track;
  return track && track.kind === Track.Kind.Audio ? (track as LocalAudioTrack) : null;
};

interface ScreenChoice {
  source: ScreenSourceInfo;
  withAudio: boolean;
}

let screenPickerResolver: ((choice: ScreenChoice | null) => void) | null = null;

const settleScreenPicker = (choice: ScreenChoice | null) => {
  const resolve = screenPickerResolver;
  screenPickerResolver = null;
  if (state.screenPickerOpen) patch({ screenPickerOpen: false });
  resolve?.(choice);
};

const askForScreenSource = () =>
  new Promise<ScreenChoice | null>((resolve) => {
    settleScreenPicker(null);
    screenPickerResolver = resolve;
    patch({ screenPickerOpen: true });
  });

const WEB_SCREEN_SOURCE: CaptureSource = { id: "web", name: "Tela", kind: "screen", thumbnail: "", appIcon: null };

const pickAndPreselect = async (): Promise<ScreenChoice | null> => {
  if (window.PARROT_WEB) return { source: WEB_SCREEN_SOURCE, withAudio: state.screenAudio && state.screenAudioSupport.supported };
  const choice = await askForScreenSource();
  if (!choice || !room) return null;
  const withAudio = choice.withAudio && state.screenAudioSupport.supported;
  await window.parrot.preselectSource(choice.source.id, withAudio);
  return { source: choice.source, withAudio };
};

const persistScreenPreferences = () => {
  const preferences: ScreenPreferences = { qualityId: state.screenQuality.id, contentHint: state.contentHint, audio: state.screenAudio };
  localStorage.setItem(SCREEN_SETTINGS_KEY, JSON.stringify(preferences));
};

const degradationFor = (hint: ContentHint): RTCDegradationPreference => (hint === "detail" ? "maintain-resolution" : "maintain-framerate");

const screenVideoConstraints = (q: ScreenShareQuality): MediaTrackConstraints => ({ width: { ideal: q.width }, height: { ideal: q.height }, frameRate: { ideal: q.frameRate } });

const screenAudioConstraints: MediaTrackConstraints = { echoCancellation: false, noiseSuppression: false, autoGainControl: false };

const screenPublishOptions = (q: ScreenShareQuality, hint: ContentHint): TrackPublishOptions => ({
  simulcast: true,
  videoCodec: preferredCodec,
  screenShareEncoding: { maxBitrate: q.maxBitrateKbps * 1000, maxFramerate: q.frameRate },
  degradationPreference: degradationFor(hint),
  dtx: false,
  red: false,
  audioPreset: AudioPresets.musicHighQualityStereo,
});

const localScreenTrack = (): LocalVideoTrack | null => {
  const track = room?.localParticipant.getTrackPublication(Track.Source.ScreenShare)?.track;
  return track && track.kind === Track.Kind.Video ? (track as LocalVideoTrack) : null;
};

const localScreenAudioTrack = (): LocalAudioTrack | null => {
  const track = room?.localParticipant.getTrackPublication(Track.Source.ScreenShareAudio)?.track;
  return track && track.kind === Track.Kind.Audio ? (track as LocalAudioTrack) : null;
};

const applyScreenEncodings = async (track: LocalVideoTrack, q: ScreenShareQuality) => {
  const sender = track.sender;
  if (!sender) return;
  for (let attempt = 0; attempt < 3; attempt++) {
    const params = sender.getParameters();
    if (!params.encodings?.length) return;
    params.encodings.forEach((encoding) => {
      const scale = encoding.scaleResolutionDownBy ?? 1;
      encoding.maxBitrate = Math.max(150_000, Math.floor((q.maxBitrateKbps * 1000) / scale ** 2));
      encoding.maxFramerate = q.frameRate;
    });
    try {
      await sender.setParameters(params);
      return;
    } catch (error) {
      if (attempt === 2) throw error;
    }
  }
};

const applyLiveScreenQuality = async () => {
  const track = localScreenTrack();
  if (!track) return;
  const { screenQuality: q, contentHint } = state;
  track.mediaStreamTrack.contentHint = contentHint;
  if (track.publishOptions) track.publishOptions = { ...track.publishOptions, ...screenPublishOptions(q, contentHint) };
  await track.mediaStreamTrack.applyConstraints(screenVideoConstraints(q));
  await track.setDegradationPreference(degradationFor(contentHint));
  await applyScreenEncodings(track, q);
};

const isCancelledCapture = (error: unknown) => /NotAllowed|AbortError|cancel|Permission denied/i.test(String(error));

void window.parrot?.screenCapabilities?.().then((capabilities) => patch({ screenAudioSupport: capabilities.audio }));

const browserSuppression = (track: LocalAudioTrack) => track.getSourceTrackSettings().noiseSuppression;

const captureOptions = () => micCaptureOptions(state.audio.noiseSuppression, state.audio.micId);

const attachNoiseProcessor = async (track: LocalAudioTrack, context: AudioContext) => {
  const processor = createNoiseProcessor(state.audio.noiseStrength);
  track.setAudioContext(context);
  try {
    if (browserSuppression(track) === true) await track.restartTrack(captureOptions());
    await track.setProcessor(processor);
    noiseProcessor = processor;
  } catch (error) {
    noiseProcessor = null;
    patch({ error: `Supressão de ruído não carregou (${(error as Error).message}). Seguindo com a do sistema.` });
    await track.restartTrack({ ...captureOptions(), noiseSuppression: true }).catch(() => undefined);
  }
};

const applyNoiseProcessor = async () => {
  const track = localMicTrack();
  if (!track || !audioContext) return;
  if (state.audio.noiseSuppression) {
    if (noiseProcessor) noiseProcessor.setStrength(state.audio.noiseStrength);
    else await attachNoiseProcessor(track, audioContext);
    return;
  }
  if (noiseProcessor) {
    await track.stopProcessor();
    noiseProcessor = null;
  }
  if (browserSuppression(track) === false) await track.restartTrack(captureOptions());
};

const NOISE_FILTER_GRACE_MS = 1500;

const captureMicrophone = async (context: AudioContext) => {
  const filterNow = state.audio.noiseSuppression && (await noiseSuppressionReadyWithin(context, NOISE_FILTER_GRACE_MS));
  const filterLater = state.audio.noiseSuppression && !filterNow;
  const track = await createLocalAudioTrack(filterLater ? { ...captureOptions(), noiseSuppression: true } : captureOptions());
  track.setAudioContext(context);
  if (filterNow) await attachNoiseProcessor(track, context);
  return track;
};

const attachNoiseProcessorWhenReady = (current: Room) => {
  if (!audioContext || !state.audio.noiseSuppression || noiseProcessor) return;
  void warmUpNoiseSuppression(audioContext)
    .then(() => (room === current ? applyNoiseProcessor() : undefined))
    .catch((error: Error) => {
      if (room === current) patch({ error: `Supressão de ruído não carregou (${error.message}). Seguindo com a do sistema.` });
    });
};

const publishMicrophone = async (current: Room, track: LocalAudioTrack) => {
  if (room !== current) return track.stop();
  await current.localParticipant.publishTrack(track, { source: Track.Source.Microphone });
  attachNoiseProcessorWhenReady(current);
};

const enableMicrophone = async (current: Room) => {
  if (current.localParticipant.getTrackPublication(Track.Source.Microphone)?.track || !audioContext) {
    await current.localParticipant.setMicrophoneEnabled(true);
    return applyNoiseProcessor();
  }
  const track = await captureMicrophone(audioContext).catch((error: Error) => {
    deviceRecovery = recoverFromDeviceError(current, error, "audioinput");
    return null;
  });
  if (track) await publishMicrophone(current, track);
  else await deviceRecovery;
};

type DeviceKey = "micId" | "cameraId" | "speakerId";

interface DeviceSlot {
  key: DeviceKey;
  kind: DeviceKind;
  label: string;
  subject: string;
  chosen: string;
}

const DEVICE_SLOTS: DeviceSlot[] = [
  { key: "micId", kind: "audioinput", label: "Microfone", subject: "O microfone", chosen: "escolhido" },
  { key: "cameraId", kind: "videoinput", label: "Câmera", subject: "A câmera", chosen: "escolhida" },
  { key: "speakerId", kind: "audiooutput", label: "Saída de áudio", subject: "A saída de áudio", chosen: "escolhida" },
];

const MEDIA_ERROR_REASONS: Record<string, string> = {
  NotAllowedError: "sem permissão do sistema",
  NotFoundError: "nenhum dispositivo encontrado",
  OverconstrainedError: "dispositivo não encontrado",
  NotReadableError: "ocupado por outro programa",
};

const lostDevices: Partial<Record<DeviceKey, DeviceOption>> = {};
let deviceRecovery: Promise<void> = Promise.resolve();

const persistAudio = () => {
  const preferred = { ...state.audio };
  for (const slot of DEVICE_SLOTS) {
    const lost = lostDevices[slot.key];
    if (lost) preferred[slot.key] = lost.deviceId;
  }
  localStorage.setItem(AUDIO_SETTINGS_KEY, JSON.stringify(preferred));
};

const applyOutputs = (speakerId: string | null) => {
  void setSoundsOutput(speakerId);
  void setSoundboardOutput(speakerId);
};

const switchRoomDevice = async (kind: DeviceKind, deviceId: string | null) => {
  if (!room) return;
  const target = kind === "videoinput" && isSystemDefault(deviceId) ? physicalDevices(await listDevices(kind, false))[0]?.deviceId : deviceId;
  await room.switchActiveDevice(kind, target || "default");
};

const fallBackToDefault = async (slot: DeviceSlot, lost: DeviceOption, reason: string) => {
  lostDevices[slot.key] = lost;
  const name = lost.label ? `${slot.subject} "${lost.label}"` : `${slot.subject} ${slot.chosen}`;
  patch({ audio: { ...state.audio, [slot.key]: null }, error: `${name} ${reason}. Voltei pro padrão do sistema.` });
  persistAudio();
  if (slot.kind === "audiooutput") applyOutputs(null);
  await switchRoomDevice(slot.kind, null).catch(() => undefined);
  if (slot.kind === "audioinput") {
    noiseProcessor = null;
    await applyNoiseProcessor();
  }
};

const recoverFromDeviceError = async (current: Room, error: Error, kind?: MediaDeviceKind) => {
  const slot = DEVICE_SLOTS.find((s) => s.kind === kind);
  const reason = MEDIA_ERROR_REASONS[error.name] ?? error.message;
  if (!slot) return patch({ error: `Dispositivo: ${reason}` });
  const chosen = state.audio[slot.key];
  if (isSystemDefault(chosen) || room !== current) return patch({ error: `${slot.label}: ${reason}` });
  const { next } = await refreshDevices(false);
  const label = next[slot.kind].find((d) => d.deviceId === chosen)?.label ?? "";
  await fallBackToDefault(slot, { deviceId: chosen!, label }, `não abriu (${reason})`);
  if (slot.kind === "audioinput") {
    await enableMicrophone(current).catch(() => undefined);
  } else if (slot.kind === "videoinput") {
    await current.localParticipant.setCameraEnabled(true).catch(() => undefined);
  }
  snapshot();
};

const reconcileDevices = async (previous: DeviceLists, next: DeviceLists) => {
  for (const slot of DEVICE_SLOTS) {
    const devices = next[slot.kind];
    if (devices.some((d) => !d.deviceId)) continue;
    const available = new Set(devices.map((d) => d.deviceId));
    const lost = lostDevices[slot.key];
    const chosen = state.audio[slot.key];
    if (lost && available.has(lost.deviceId) && isSystemDefault(chosen)) {
      delete lostDevices[slot.key];
      await voice.setAudioSettings({ [slot.key]: lost.deviceId });
    } else if (!isSystemDefault(chosen) && !available.has(chosen!)) {
      const label = previous[slot.kind].find((d) => d.deviceId === chosen)?.label ?? "";
      await fallBackToDefault(slot, { deviceId: chosen!, label }, "sumiu");
    }
  }
  if (room) snapshot();
};

let socketWasConnected = getAppState().wsConnected;
subscribeApp(() => {
  const connected = getAppState().wsConnected;
  if (connected && !socketWasConnected) {
    lastVoiceState = "";
    if (room) snapshot();
  }
  socketWasConnected = connected;
});

installVideoCodecPreferences();
startVoiceDiagnostics(() => state.channelId);
onDevicesChanged((previous, next) => void reconcileDevices(previous, next));
applyOutputs(state.audio.speakerId);

let appliedBoardGain = soundboardListenGain();
subscribeSoundboard(() => {
  const gain = soundboardListenGain();
  if (gain === appliedBoardGain) return;
  appliedBoardGain = gain;
  room?.remoteParticipants.forEach(applyParticipantVolume);
});

export const voice = {
  async join(channelId: string, { entrance = true }: { entrance?: boolean } = {}) {
    let credentials: { url: string; token: string };
    try {
      credentials = await api.voiceToken(channelId);
    } catch (error) {
      patch({ error: (error as Error).message });
      return false;
    }
    if (room) void voice.leave();
    patch({ channelId, status: "connecting", error: null, handRaised: false });
    preloadSounds();
    const wantMic = state.micEnabled;
    let attempt: Room | null = null;
    let micCapture: Promise<{ track: LocalAudioTrack | null; error: Error | null }> | null = null;
    try {
      const { url, token } = credentials;
      audioContext ??=new AudioContext({ sampleRate: 48000, latencyHint: "interactive" });
      void audioContext.resume();
      attachSoundboard(audioContext);
      calibrateSpatialVoices();
      noiseProcessor = null;
      if (state.audio.noiseSuppression) void warmUpNoiseSuppression(audioContext).catch((error) => console.error("DeepFilterNet3 não carregou:", error));
      micCapture = wantMic ? captureMicrophone(audioContext).then((track) => ({ track, error: null }), (error: Error) => ({ track: null, error })) : null;
      const next = new Room({
        adaptiveStream: true,
        dynacast: true,
        webAudioMix: { audioContext },
        audioCaptureDefaults: captureOptions(),
        videoCaptureDefaults: { resolution: { width: 1280, height: 720, frameRate: 30 }, deviceId: cameraConstraint(state.audio.cameraId) },
        audioOutput: { deviceId: state.audio.speakerId ?? undefined },
        publishDefaults: { simulcast: true, videoCodec: preferredCodec, red: true, dtx: true },
      });
      room = next;
      attempt = next;
      void next.prepareConnection(url, token).catch(() => undefined);
      next
        .on(RoomEvent.ParticipantConnected, (participant) => {
          if (room === next) playMelody("enter", participant.identity);
          applyParticipantVolume(participant);
          snapshot();
        })
        .on(RoomEvent.ParticipantDisconnected, (participant) => {
          if (room === next) playMelody("leave", participant.identity);
          snapshot();
        })
        .on(RoomEvent.TrackSubscribed, (track, publication, participant) => {
          attachAudio(track, publication, participant);
          if (room === next && publication.source === Track.Source.ScreenShare) playSound("screen-on");
          snapshot();
        })
        .on(RoomEvent.TrackUnsubscribed, (track, publication) => {
          detachAudio(track, publication);
          if (room === next && publication.source === Track.Source.ScreenShare) playSound("screen-off");
          snapshot();
        })
        .on(RoomEvent.TrackUnpublished, snapshot)
        .on(RoomEvent.TrackMuted, snapshot)
        .on(RoomEvent.TrackUnmuted, snapshot)
        .on(RoomEvent.LocalTrackPublished, snapshot)
        .on(RoomEvent.LocalTrackUnpublished, snapshot)
        .on(RoomEvent.ActiveSpeakersChanged, snapshot)
        .on(RoomEvent.ActiveDeviceChanged, snapshot)
        .on(RoomEvent.MediaDevicesError, (error, kind) => {
          reportVoice("media-device-error", `${kind ?? "?"}: ${error.name} ${error.message}`);
          deviceRecovery = recoverFromDeviceError(next, error, kind);
        })
        .on(RoomEvent.SignalReconnecting, () => reportVoice("signal-reconnecting"))
        .on(RoomEvent.Reconnecting, () => {
          reportVoice("reconnecting");
          patch({ status: "reconnecting" });
        })
        .on(RoomEvent.Reconnected, () => {
          reportVoice("reconnected");
          patch({ status: "connected" });
        })
        .on(RoomEvent.ConnectionQualityChanged, (quality, participant) => {
          if (participant.isLocal && (quality === ConnectionQuality.Lost || quality === ConnectionQuality.Poor)) reportVoice("local-quality", quality);
        })
        .on(RoomEvent.Disconnected, (reason) => {
          reportVoice("disconnected", reason === undefined ? "unknown" : DisconnectReason[reason]);
          if (room === next) voice.leave();
        });
      const mic = await micCapture;
      if (room !== next) {
        mic?.track?.stop();
        return false;
      }
      await next.connect(url, token);
      if (room !== next) {
        mic?.track?.stop();
        return false;
      }
      next.remoteParticipants.forEach(applyParticipantVolume);
      if (mic?.error) deviceRecovery = recoverFromDeviceError(next, mic.error, "audioinput");
      const boardTrack = soundboardTrack();
      await Promise.all([
        mic?.track ? publishMicrophone(next, mic.track).catch(() => deviceRecovery) : deviceRecovery,
        boardTrack ? next.localParticipant.publishTrack(boardTrack, { name: SOUNDBOARD_TRACK_NAME, source: Track.Source.Unknown, dtx: true, red: false }) : Promise.resolve(),
      ]);
      if (room !== next) return false;
      patch({ status: "connected" });
      reportVoice("joined", { micWanted: wantMic, micPublished: Boolean(localMicTrack()), micError: mic?.error?.name, noiseSuppression: state.audio.noiseSuppression });
      playMelody("enter", next.localParticipant.identity);
      snapshot();
      startSpeakingMeter(audioContext, () => micTracksOf(next), snapshot);
      void refreshDevices(false).then((devices) => reconcileDevices(devices.previous, devices.next));
      void preloadAll();
      if (entrance) void playEntranceSound(channelId);
      snapshot();
      return true;
    } catch (error) {
      void micCapture?.then((mic) => mic.track?.stop());
      if (attempt && room !== attempt) return false;
      reportVoice("join-failed", (error as Error).message);
      room = null;
      stopSpeakingMeter();
      patch({ channelId: null, status: "idle", error: (error as Error).message, handRaised: false });
      sendVoiceState({ channelId: null, muted: false, deafened: false, camera: false, screen: false, handRaised: false });
      return false;
    }
  },

  async leave() {
    const current = room;
    room = null;
    noiseProcessor = null;
    stopSpeakingMeter();
    stopAll();
    if (current) {
      reportVoice("left");
      playMelody("leave", current.localParticipant.identity);
    }
    audioElements.clear();
    void audioContext?.suspend();
    settleScreenPicker(null);
    patch({ channelId: null, status: "idle", tiles: [], cameraEnabled: false, screenEnabled: false, screenAudioLive: false, screenSource: null, micDeviceId: null, cameraDeviceId: null, watchingMusic: false, musicVideoLive: false, handRaised: false });
    sendVoiceState({ channelId: null, muted: false, deafened: false, camera: false, screen: false, handRaised: false });
    await current?.disconnect();
  },

  async toggleMic() {
    const enabled = !state.micEnabled;
    if (enabled && state.deafened) {
      await voice.setDeafened(false, { restoreMic: false });
    }
    await voice.setMicEnabled(enabled);
  },

  async setMicEnabled(enabled: boolean, { silent = false } = {}) {
    patch({ micEnabled: enabled });
    if (!silent) playSound(enabled ? "mic-on" : "mic-off");
    if (room) {
      if (enabled) await enableMicrophone(room).catch(() => deviceRecovery);
      else await room.localParticipant.setMicrophoneEnabled(false).catch(() => deviceRecovery);
    }
    snapshot();
  },

  async toggleCamera() {
    if (!room) return;
    await room.localParticipant.setCameraEnabled(!state.cameraEnabled).catch(() => deviceRecovery);
    snapshot();
  },

  toggleHand() {
    voice.setHandRaised(!state.handRaised);
  },

  setHandRaised(raised: boolean) {
    if (raised === state.handRaised || (raised && !room)) return;
    patch({ handRaised: raised });
    snapshot();
  },

  toggleDeafen() {
    return voice.setDeafened(!state.deafened);
  },

  async setDeafened(deafened: boolean, { restoreMic = true } = {}) {
    if (deafened === state.deafened) return;
    playSound(deafened ? "hear-off" : "hear-on");
    if (deafened) {
      patch({ deafened, micBeforeDeafen: state.micEnabled });
      setSoundboardMonitor(false);
      applyAllVolumes();
      if (state.micEnabled) await voice.setMicEnabled(false, { silent: true });
    } else {
      const wasMicOn = state.micBeforeDeafen;
      patch({ deafened, micBeforeDeafen: null });
      setSoundboardMonitor(true);
      applyAllVolumes();
      if (restoreMic && wasMicOn && !state.micEnabled) await voice.setMicEnabled(true, { silent: true });
    }
    snapshot();
  },

  async setAudioSettings(next: Partial<AudioSettings>) {
    const previous = state.audio;
    const audio = { ...state.audio, ...next };
    for (const slot of DEVICE_SLOTS) if (next[slot.key] !== undefined) delete lostDevices[slot.key];
    patch({ audio });
    persistAudio();
    if (next.speakerId !== undefined) applyOutputs(next.speakerId);
    if (room) {
      const switchOrRevert = async ({ kind, key, label }: DeviceSlot) => {
        if (next[key] === undefined || next[key] === previous[key]) return;
        try {
          await switchRoomDevice(kind, next[key]);
        } catch (error) {
          patch({ error: `${label}: ${(error as Error).message}. Voltei pro anterior.`, audio: { ...state.audio, [key]: previous[key] } });
          persistAudio();
          if (kind === "audiooutput") applyOutputs(previous[key]);
          await switchRoomDevice(kind, previous[key]).catch(() => undefined);
        }
        if (kind === "audioinput") noiseProcessor = null;
      };
      for (const slot of DEVICE_SLOTS) await switchOrRevert(slot);
      snapshot();
    }
    await applyNoiseProcessor();
  },

  setParticipantVolume(identity: string, volume: number) {
    const participantVolumes = { ...state.participantVolumes, [identity]: Math.min(200, Math.max(0, Math.round(volume))) };
    patch({ participantVolumes });
    saveParticipantPreferences();
    const participant = room?.remoteParticipants.get(identity);
    if (participant) applyParticipantVolume(participant);
  },

  setSpatialEnabled(enabled: boolean) {
    if (enabled === state.spatialEnabled) return;
    patch({ spatialEnabled: enabled });
    saveSpatialPreferences();
    reportVoice("spatial-audio", enabled ? "on" : "off");
    calibrateSpatialVoices();
    room?.remoteParticipants.forEach((participant) => applyParticipantVolume(participant));
  },

  setSpatialMix(next: Partial<SpatialMix>) {
    patch({
      spatialBlend: next.blend === undefined ? state.spatialBlend : sanitizeBlend(next.blend),
      spatialRoomSize: next.roomSize === undefined ? state.spatialRoomSize : sanitizeRoomSize(next.roomSize),
    });
    saveSpatialPreferences();
    retuneSpatialVoices();
  },

  setSpatialPosition(identity: string, point: SpatialPoint, { persist = true }: { persist?: boolean } = {}) {
    patch({ spatialPositions: placeByHand(spatialOrder(), state.spatialPositions, identity, point, state.spatialArrangement) });
    if (persist) saveSpatialPreferences();
    applySpatialLayout();
  },

  setSpatialArrangement(arrangement: SpatialArrangement) {
    patch({ spatialArrangement: sanitizeArrangement(arrangement), spatialPositions: {} });
    saveSpatialPreferences();
    applySpatialLayout();
  },

  setWatchingMusic(watchingMusic: boolean) {
    patch({ watchingMusic });
  },

  setMusicVideoLive(musicVideoLive: boolean) {
    patch({ musicVideoLive });
    const music = room?.remoteParticipants.get(MUSIC_ID);
    if (music) applyParticipantVolume(music);
  },

  setLocallyMuted(identity: string, muted: boolean) {
    const locallyMuted = { ...state.locallyMuted, [identity]: muted };
    patch({ locallyMuted });
    saveParticipantPreferences();
    const participant = room?.remoteParticipants.get(identity);
    if (participant) applyParticipantVolume(participant);
  },

  setScreenVolume(identity: string, volume: number) {
    const screenVolumes = { ...state.screenVolumes, [identity]: Math.min(200, Math.max(0, Math.round(volume))) };
    patch({ screenVolumes });
    saveParticipantPreferences();
    const participant = room?.remoteParticipants.get(identity);
    if (participant) applyParticipantVolume(participant);
  },

  setScreenMuted(identity: string, muted: boolean) {
    const screenMuted = { ...state.screenMuted, [identity]: muted };
    patch({ screenMuted });
    saveParticipantPreferences();
    const participant = room?.remoteParticipants.get(identity);
    if (participant) applyParticipantVolume(participant);
  },

  noiseStats() {
    return noiseProcessor?.stats() ?? Promise.resolve(null);
  },

  gainOf(track: RemoteAudioTrack | undefined) {
    return track ? (trackGains.get(track)?.gain.value ?? null) : null;
  },

  pannerOf(track: RemoteAudioTrack | undefined) {
    const spatial = track && spatialTracks.has(track) ? spatialVoices.get(track) : undefined;
    return spatial ? describeSpatialVoice(spatial) : null;
  },

  async setScreenOptions(quality: ScreenShareQuality, contentHint: ContentHint) {
    if (quality.id === state.screenQuality.id && contentHint === state.contentHint) return;
    patch({ screenQuality: quality, contentHint });
    persistScreenPreferences();
    if (!localScreenTrack()) return;
    try {
      await applyLiveScreenQuality();
    } catch (error) {
      patch({ error: `Não deu pra mudar a qualidade agora: ${(error as Error).message}` });
    }
    snapshot();
  },

  chooseScreenSource(source: ScreenSourceInfo | null, withAudio: boolean) {
    if (source && withAudio !== state.screenAudio) {
      patch({ screenAudio: withAudio });
      persistScreenPreferences();
    }
    settleScreenPicker(source ? { source, withAudio } : null);
  },

  async startScreen(): Promise<void> {
    if (!room) return;
    if (localScreenTrack()) return voice.switchScreenSource();
    const choice = await pickAndPreselect();
    const current = room;
    if (!choice || !current || localScreenTrack()) return;
    const { screenQuality: q, contentHint } = state;
    try {
      await current.localParticipant.setScreenShareEnabled(
        true,
        { resolution: { width: q.width, height: q.height, frameRate: q.frameRate }, contentHint, audio: choice.withAudio ? screenAudioConstraints : false },
        screenPublishOptions(q, contentHint),
      );
      if (current.localParticipant.isScreenShareEnabled) {
        patch({ screenSource: choice.source });
        playSound("screen-on");
      }
    } catch (error) {
      if (!isCancelledCapture(error)) patch({ error: `Compartilhamento falhou: ${(error as Error).message}` });
    }
    snapshot();
  },

  async switchScreenSource(): Promise<void> {
    if (!localScreenTrack()) return voice.startScreen();
    const choice = await pickAndPreselect();
    const current = room;
    const videoTrack = localScreenTrack();
    if (!choice || !current || !videoTrack) return;
    let stream: MediaStream;
    try {
      stream = await navigator.mediaDevices.getDisplayMedia({ video: screenVideoConstraints(state.screenQuality), audio: choice.withAudio ? screenAudioConstraints : false });
    } catch (error) {
      if (!isCancelledCapture(error)) patch({ error: `Não deu pra trocar a tela: ${(error as Error).message}` });
      return;
    }
    const [nextVideo] = stream.getVideoTracks();
    const [nextAudio] = stream.getAudioTracks();
    if (!nextVideo || current !== room || localScreenTrack() !== videoTrack) {
      stream.getTracks().forEach((t) => t.stop());
      return;
    }
    try {
      nextVideo.contentHint = state.contentHint;
      await videoTrack.replaceTrack(nextVideo, { userProvidedTrack: false });
      await applyScreenEncodings(videoTrack, state.screenQuality);
      const audioTrack = localScreenAudioTrack();
      if (nextAudio && audioTrack) {
        await audioTrack.replaceTrack(nextAudio, { userProvidedTrack: false });
      } else if (nextAudio) {
        const published = new LocalAudioTrack(nextAudio, undefined, false);
        published.source = Track.Source.ScreenShareAudio;
        await current.localParticipant.publishTrack(published, { ...screenPublishOptions(state.screenQuality, state.contentHint), source: Track.Source.ScreenShareAudio });
      } else if (audioTrack) {
        await current.localParticipant.unpublishTrack(audioTrack);
      }
      patch({ screenSource: choice.source });
    } catch (error) {
      stream.getTracks().forEach((t) => t.stop());
      patch({ error: `Não deu pra trocar a tela: ${(error as Error).message}` });
    }
    snapshot();
  },

  async stopScreen() {
    if (!room) return;
    await room.localParticipant.setScreenShareEnabled(false);
    playSound("screen-off");
    snapshot();
  },

  clearError() {
    patch({ error: null });
  },
};

export type { LocalParticipant };

Object.defineProperty(window, "parrotDebug", { value: { get room() { return room; }, get state() { return state; }, pickScreenSource: () => askForScreenSource() } });
Object.defineProperty(window, "parrotDebugVoice", { value: voice });
Object.defineProperty(window, "parrotDebugSoundboardMonitor", { value: isSoundboardMonitorEnabled });
Object.defineProperty(window, "parrotDebugOutputs", { value: { get sounds() { return soundsOutputSink(); }, get soundboard() { return soundboardOutputSink(); } } });
