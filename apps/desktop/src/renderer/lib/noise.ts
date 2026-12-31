import type { AudioCaptureOptions, AudioProcessorOptions, Track, TrackProcessor } from "livekit-client";
import { DeepFilterNet3Core } from "deepfilternet3-noise-filter";
import { micConstraint } from "./devices";

export const NOISE_STRENGTH = { min: 20, max: 100, step: 10, default: 30 } as const;

export interface NoiseStats {
  engine: "deepfilternet3";
  strength: number;
  attached: boolean;
}

export interface NoiseProcessor extends TrackProcessor<Track.Kind.Audio, AudioProcessorOptions> {
  setStrength: (strength: number) => void;
  stats: () => Promise<NoiseStats | null>;
}

const ASSETS_URL = window.PARROT_WEB ? `${location.origin}/deepfilternet3` : "parrot-assets://deepfilternet3";

let engine: DeepFilterNet3Core | null = null;
const workletNodes = new WeakMap<AudioContext, Promise<AudioWorkletNode>>();

const loadEngine = () => {
  engine ??= new DeepFilterNet3Core({ sampleRate: 48000, noiseReductionLevel: NOISE_STRENGTH.default, assetConfig: { cdnUrl: ASSETS_URL } });
  return engine;
};

const workletFor = (audioContext: AudioContext) => {
  const existing = workletNodes.get(audioContext);
  if (existing) return existing;
  const core = loadEngine();
  const pending = core.initialize().then(() => core.createAudioWorkletNode(audioContext));
  pending.catch(() => workletNodes.delete(audioContext));
  workletNodes.set(audioContext, pending);
  return pending;
};

export const warmUpNoiseSuppression = (audioContext: AudioContext) => workletFor(audioContext).then(() => undefined);

export const noiseSuppressionReadyWithin = (audioContext: AudioContext, ms: number) =>
  Promise.race([
    workletFor(audioContext).then(
      () => true,
      () => false,
    ),
    new Promise<boolean>((resolve) => setTimeout(() => resolve(false), ms)),
  ]);

export const micCaptureOptions = (parrotSuppression: boolean, deviceId: string | null): AudioCaptureOptions => ({
  echoCancellation: true,
  noiseSuppression: !parrotSuppression,
  autoGainControl: true,
  deviceId: micConstraint(deviceId),
});

export const createNoiseProcessor = (strength: number): NoiseProcessor => {
  let source: MediaStreamAudioSourceNode | null = null;
  let node: AudioWorkletNode | null = null;
  let destination: MediaStreamAudioDestinationNode | null = null;
  let currentContext: AudioContext | null = null;
  let currentStrength = strength;
  let generation = 0;

  const teardown = () => {
    generation++;
    source?.disconnect();
    if (node && destination) node.disconnect(destination);
    destination?.disconnect();
    source = null;
    node = null;
    destination = null;
  };

  const processor: NoiseProcessor = {
    name: "deepfilternet3",
    processedTrack: undefined,
    async init({ track, audioContext }) {
      teardown();
      const attempt = generation;
      currentContext = audioContext;
      if (audioContext.state === "suspended") await audioContext.resume();
      const worklet = await workletFor(audioContext);
      if (attempt !== generation) return;
      node = worklet;
      loadEngine().setSuppressionLevel(currentStrength);
      loadEngine().setNoiseSuppressionEnabled(true);
      source = audioContext.createMediaStreamSource(new MediaStream([track]));
      destination = audioContext.createMediaStreamDestination();
      source.connect(node).connect(destination);
      processor.processedTrack = destination.stream.getAudioTracks()[0];
    },
    async restart(opts) {
      const audioContext = opts.audioContext ?? currentContext;
      if (!audioContext) throw new Error("DeepFilterNet3 reiniciou sem AudioContext");
      await processor.init({ ...opts, audioContext });
    },
    async destroy() {
      teardown();
      processor.processedTrack = undefined;
    },
    setStrength(next) {
      currentStrength = next;
      if (node) loadEngine().setSuppressionLevel(next);
    },
    stats() {
      return Promise.resolve({ engine: "deepfilternet3", strength: currentStrength, attached: node !== null });
    },
  };
  return processor;
};
