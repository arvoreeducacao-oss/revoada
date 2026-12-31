export const OUTPUT_CEILING = 0.5;
export const LIMITER_KNEE = 0.35;
export const LIMITER_INPUT_RANGE = 4;

const CURVE_SAMPLES = 4097;

export const limitSample = (sample: number) => {
  const magnitude = Math.abs(sample);
  if (magnitude <= LIMITER_KNEE) return sample;
  const span = OUTPUT_CEILING - LIMITER_KNEE;
  return Math.sign(sample) * (LIMITER_KNEE + span * Math.tanh((magnitude - LIMITER_KNEE) / span));
};

const limiterCurve = Float32Array.from({ length: CURVE_SAMPLES }, (_, i) => limitSample(((i / (CURVE_SAMPLES - 1)) * 2 - 1) * LIMITER_INPUT_RANGE));

const limiters = new WeakMap<AudioNode, AudioNode>();

export const limitedInput = (output: AudioNode) => {
  const existing = limiters.get(output);
  if (existing) return existing;
  const headroom = new GainNode(output.context, { gain: 1 / LIMITER_INPUT_RANGE });
  const shaper = new WaveShaperNode(output.context, { curve: limiterCurve, oversample: "2x" });
  headroom.connect(shaper).connect(output);
  limiters.set(output, headroom);
  return headroom;
};
