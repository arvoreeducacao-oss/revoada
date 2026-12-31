const LOUD_RMS = 0.02;
const HANGOVER_MS = 250;
const TICK_MS = 50;
const FFT_SIZE = 512;

interface Meter {
  trackId: string;
  source: MediaStreamAudioSourceNode;
  analyser: AnalyserNode;
  samples: Uint8Array<ArrayBuffer>;
  loudAt: number;
  speaking: boolean;
}

const meters = new Map<string, Meter>();
let timer: number | null = null;

export const speakingOf = (identity: string): boolean | null => meters.get(identity)?.speaking ?? null;

const dispose = (identity: string) => {
  const meter = meters.get(identity);
  if (!meter) return;
  meter.source.disconnect();
  meter.analyser.disconnect();
  meters.delete(identity);
};

const meterFor = (context: AudioContext, identity: string, track: MediaStreamTrack | null): Meter | null => {
  const current = meters.get(identity);
  if (!track) {
    if (current) dispose(identity);
    return null;
  }
  if (current?.trackId === track.id) return current;
  if (current) dispose(identity);
  const source = context.createMediaStreamSource(new MediaStream([track]));
  const analyser = context.createAnalyser();
  analyser.fftSize = FFT_SIZE;
  source.connect(analyser);
  const meter: Meter = { trackId: track.id, source, analyser, samples: new Uint8Array(analyser.fftSize), loudAt: 0, speaking: false };
  meters.set(identity, meter);
  return meter;
};

const rmsOf = (meter: Meter) => {
  meter.analyser.getByteTimeDomainData(meter.samples);
  let sum = 0;
  for (const sample of meter.samples) {
    const centered = (sample - 128) / 128;
    sum += centered * centered;
  }
  return Math.sqrt(sum / meter.samples.length);
};

export const startSpeakingMeter = (context: AudioContext, micTracks: () => Iterable<[string, MediaStreamTrack | null]>, onChange: () => void) => {
  stopSpeakingMeter();
  timer = window.setInterval(() => {
    const now = Date.now();
    const seen = new Set<string>();
    let changed = false;
    for (const [identity, track] of micTracks()) {
      seen.add(identity);
      const had = meters.has(identity);
      const meter = meterFor(context, identity, track);
      if (!meter) {
        if (had) changed = true;
        continue;
      }
      if (rmsOf(meter) >= LOUD_RMS) meter.loudAt = now;
      const speaking = now - meter.loudAt < HANGOVER_MS;
      if (speaking !== meter.speaking) {
        meter.speaking = speaking;
        changed = true;
      }
    }
    for (const identity of [...meters.keys()]) {
      if (!seen.has(identity)) {
        dispose(identity);
        changed = true;
      }
    }
    if (changed) onChange();
  }, TICK_MS);
};

export const stopSpeakingMeter = () => {
  if (timer !== null) window.clearInterval(timer);
  timer = null;
  for (const identity of [...meters.keys()]) dispose(identity);
};
