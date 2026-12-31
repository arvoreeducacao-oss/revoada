import { micConstraint } from "./devices";
import { getVoiceState } from "./voice";

export interface Recording {
  level: () => number;
  elapsedMs: () => number;
  stop: () => Promise<{ blob: Blob; durationMs: number } | null>;
  cancel: () => void;
}

const RECORDER_TYPES = ["audio/webm;codecs=opus", "audio/ogg;codecs=opus", "audio/webm", "audio/mp4"];

const record = (stream: MediaStream, context: AudioContext, limitMs: number, onLimit: () => void): Recording => {
  const analyser = new AnalyserNode(context, { fftSize: 512 });
  const input = context.createMediaStreamSource(stream);
  input.connect(analyser);
  const samples = new Float32Array(analyser.fftSize);
  const mimeType = RECORDER_TYPES.find((type) => MediaRecorder.isTypeSupported(type));
  const recorder = new MediaRecorder(stream, mimeType ? { mimeType, audioBitsPerSecond: 96_000 } : undefined);
  const chunks: Blob[] = [];
  recorder.ondataavailable = (event) => {
    if (event.data.size > 0) chunks.push(event.data);
  };
  const startedAt = performance.now();
  let stoppedAt: number | null = null;
  const closeContext = () => {
    if (context.state !== "closed") void context.close();
  };
  const release = () => {
    input.disconnect();
    for (const track of stream.getTracks()) track.stop();
  };
  const finished = new Promise<Blob>((resolve) => {
    recorder.onstop = () => {
      release();
      resolve(new Blob(chunks, { type: (recorder.mimeType || mimeType || "audio/webm").split(";")[0] }));
    };
  });
  recorder.start(250);
  const limit = setTimeout(onLimit, limitMs);
  let cancelled = false;
  return {
    level: () => {
      analyser.getFloatTimeDomainData(samples);
      let sum = 0;
      for (const sample of samples) sum += sample * sample;
      return Math.min(1, Math.sqrt(sum / samples.length) * 5);
    },
    elapsedMs: () => (stoppedAt ?? performance.now()) - startedAt,
    stop: async () => {
      clearTimeout(limit);
      stoppedAt ??= performance.now();
      if (recorder.state !== "inactive") recorder.stop();
      const blob = await finished;
      if (cancelled || blob.size === 0) {
        closeContext();
        return null;
      }
      const measured = Math.round(Math.min(limitMs, stoppedAt - startedAt));
      try {
        const decoded = await context.decodeAudioData(await blob.arrayBuffer());
        return { blob, durationMs: Math.round(Math.min(limitMs, decoded.duration * 1000 || measured)) };
      } catch {
        return { blob, durationMs: measured };
      } finally {
        closeContext();
      }
    },
    cancel: () => {
      cancelled = true;
      clearTimeout(limit);
      if (recorder.state !== "inactive") recorder.stop();
      else release();
      closeContext();
    },
  };
};

export const startRecording = async (limitMs: number, onLimit: () => void): Promise<Recording> => {
  const micId = getVoiceState().audio.micId;
  const stream = await navigator.mediaDevices.getUserMedia({
    audio: { deviceId: micConstraint(micId), echoCancellation: true, noiseSuppression: false, autoGainControl: true },
  });
  const context = new AudioContext();
  try {
    return record(stream, context, limitMs, onLimit);
  } catch (error) {
    for (const track of stream.getTracks()) track.stop();
    void context.close();
    throw error;
  }
};
