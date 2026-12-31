import { ARC_RADIUS, SPATIAL_REF_DISTANCE, blendGains, pannerPosition, rolloffForRoom, type SpatialPoint } from "./spatial";

export interface SpatialMix {
  blend: number;
  roomSize: number;
}

export interface SpatialVoice {
  panner: PannerNode;
  wet: GainNode;
  delay: DelayNode;
  dry: GainNode;
  sum: GainNode;
  place: string;
}

interface Calibration {
  latencySeconds: number;
  makeup: number;
}

const CALIBRATION_FRAMES = 4096;
const FALLBACK_LATENCY_FRAMES = 305;
const FALLBACK_SAMPLE_RATE = 48000;
const MAX_LATENCY_SECONDS = 0.05;
const MAKEUP_LIMITS = { min: 0.5, max: 4 };
const GLIDE_SECONDS = 0.04;

let calibration: Calibration = { latencySeconds: FALLBACK_LATENCY_FRAMES / FALLBACK_SAMPLE_RATE, makeup: 1 };
const calibrations = new Map<number, Promise<Calibration>>();

const pannerOptions = (roomSize: number): PannerOptions => ({
  panningModel: "HRTF",
  distanceModel: "inverse",
  refDistance: SPATIAL_REF_DISTANCE,
  rolloffFactor: rolloffForRoom(roomSize),
  maxDistance: 100,
  channelCount: 1,
  channelCountMode: "explicit",
});

const measure = async (sampleRate: number): Promise<Calibration> => {
  const context = new OfflineAudioContext(2, CALIBRATION_FRAMES, sampleRate);
  const impulse = context.createBuffer(1, CALIBRATION_FRAMES, sampleRate);
  impulse.getChannelData(0)[0] = 1;
  const front = pannerPosition({ x: 0, y: -ARC_RADIUS });
  const panner = new PannerNode(context, { ...pannerOptions(64), positionX: front.x, positionY: front.y, positionZ: front.z });
  const source = new AudioBufferSourceNode(context, { buffer: impulse });
  source.connect(panner).connect(context.destination);
  source.start();
  const rendered = await context.startRendering();
  const left = rendered.getChannelData(0);
  const right = rendered.getChannelData(1);
  let peakIndex = 0;
  let peakValue = 0;
  let energy = 0;
  for (let i = 0; i < left.length; i += 1) {
    const both = Math.abs(left[i]!) + Math.abs(right[i]!);
    if (both > peakValue) {
      peakValue = both;
      peakIndex = i;
    }
    energy += left[i]! ** 2 + right[i]! ** 2;
  }
  const latencySeconds = peakIndex / sampleRate;
  const earLevel = Math.sqrt(energy / 2);
  if (!(latencySeconds > 0 && latencySeconds < MAX_LATENCY_SECONDS) || !(earLevel > 0)) throw new Error("HRTF sem resposta medível");
  return { latencySeconds, makeup: Math.min(MAKEUP_LIMITS.max, Math.max(MAKEUP_LIMITS.min, 1 / earLevel)) };
};

export const calibrateSpatial = (sampleRate: number) => {
  let pending = calibrations.get(sampleRate);
  if (!pending) {
    pending = measure(sampleRate).catch(() => ({ latencySeconds: FALLBACK_LATENCY_FRAMES / FALLBACK_SAMPLE_RATE, makeup: 1 }));
    calibrations.set(sampleRate, pending);
  }
  return pending.then((result) => {
    calibration = result;
    return result;
  });
};

const setParam = (context: BaseAudioContext, param: AudioParam, value: number, glide: boolean) => {
  if (glide) param.setTargetAtTime(value, context.currentTime, GLIDE_SECONDS);
  else param.value = value;
};

export const placeSpatialVoice = (context: BaseAudioContext, voice: SpatialVoice, point: SpatialPoint, glide: boolean) => {
  const place = `${point.x},${point.y}`;
  if (voice.place === place) return;
  voice.place = place;
  const { x, y, z } = pannerPosition(point);
  setParam(context, voice.panner.positionX, x, glide);
  setParam(context, voice.panner.positionY, y, glide);
  setParam(context, voice.panner.positionZ, z, glide);
};

export const tuneSpatialVoice = (context: BaseAudioContext, voice: SpatialVoice, mix: SpatialMix, glide: boolean) => {
  const gains = blendGains(mix.blend, calibration.makeup);
  setParam(context, voice.dry.gain, gains.dry, glide);
  setParam(context, voice.wet.gain, gains.wet, glide);
  voice.delay.delayTime.value = calibration.latencySeconds;
  voice.panner.rolloffFactor = rolloffForRoom(mix.roomSize);
};

export const createSpatialVoice = (context: BaseAudioContext, mix: SpatialMix, point: SpatialPoint): SpatialVoice => {
  const voice: SpatialVoice = {
    panner: new PannerNode(context, pannerOptions(mix.roomSize)),
    wet: new GainNode(context),
    delay: new DelayNode(context, { maxDelayTime: MAX_LATENCY_SECONDS }),
    dry: new GainNode(context),
    sum: new GainNode(context),
    place: "",
  };
  tuneSpatialVoice(context, voice, mix, false);
  placeSpatialVoice(context, voice, point, false);
  return voice;
};

export const unwireSpatialVoice = (voice: SpatialVoice) => {
  for (const node of [voice.panner, voice.wet, voice.delay, voice.dry, voice.sum]) node.disconnect();
};

export const wireSpatialVoice = (input: AudioNode, voice: SpatialVoice): AudioNode[] => {
  input.connect(voice.panner);
  voice.panner.connect(voice.wet);
  voice.wet.connect(voice.sum);
  return [input, voice.delay, voice.dry, voice.sum];
};

export const describeSpatialVoice = (voice: SpatialVoice) => ({
  x: voice.panner.positionX.value,
  y: voice.panner.positionY.value,
  z: voice.panner.positionZ.value,
  model: voice.panner.panningModel,
  rolloff: voice.panner.rolloffFactor,
  dry: voice.dry.gain.value,
  wet: voice.wet.gain.value,
  delay: voice.delay.delayTime.value,
});
