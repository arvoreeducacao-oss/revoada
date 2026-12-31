import { useEffect, useSyncExternalStore } from "react";
import { Room } from "livekit-client";

export interface DeviceOption {
  deviceId: string;
  label: string;
}

export type DeviceKind = "audioinput" | "audiooutput" | "videoinput";
export type DeviceLists = Record<DeviceKind, DeviceOption[]>;

const DEVICE_KINDS: DeviceKind[] = ["audioinput", "audiooutput", "videoinput"];
const SYSTEM_DEFAULT_IDS = new Set(["default", "communications"]);
const DEFAULT_LABEL_PREFIX = /^(default|padrão)\s*-\s*/i;
const BROWSER_RANKS_DEVICES = /Chrome\//.test(navigator.userAgent) && !/Android/.test(navigator.userAgent);

export const listDevices = async (kind: DeviceKind, requestPermissions = true): Promise<DeviceOption[]> => {
  const devices = await Room.getLocalDevices(kind, requestPermissions).catch(() => [] as MediaDeviceInfo[]);
  return devices.map((d, i) => ({ deviceId: d.deviceId, label: d.label || `${kind === "audioinput" ? "Microfone" : kind === "audiooutput" ? "Saída" : "Câmera"} ${i + 1}` }));
};

let deviceLists: DeviceLists = { audioinput: [], audiooutput: [], videoinput: [] };
const deviceListeners = new Set<() => void>();
const deviceChangeHandlers = new Set<(previous: DeviceLists, next: DeviceLists) => void>();

export const refreshDevices = async (requestPermissions = false, kinds: DeviceKind[] = DEVICE_KINDS) => {
  const listed = await Promise.all(kinds.map((kind) => listDevices(kind, requestPermissions)));
  const previous = deviceLists;
  deviceLists = { ...deviceLists };
  kinds.forEach((kind, i) => (deviceLists[kind] = listed[i]!));
  deviceListeners.forEach((l) => l());
  return { previous, next: deviceLists };
};

export const onDevicesChanged = (handler: (previous: DeviceLists, next: DeviceLists) => void) => {
  deviceChangeHandlers.add(handler);
  return () => deviceChangeHandlers.delete(handler);
};

navigator.mediaDevices?.addEventListener("devicechange", (event) => {
  if (BROWSER_RANKS_DEVICES) event.stopImmediatePropagation();
  void refreshDevices().then(({ previous, next }) => deviceChangeHandlers.forEach((handler) => handler(previous, next)));
});

export const useDevices = (kind: DeviceKind, requestPermissions = false) => {
  useEffect(() => {
    void refreshDevices(requestPermissions, [kind]);
  }, [kind, requestPermissions]);
  return useSyncExternalStore((l) => (deviceListeners.add(l), () => deviceListeners.delete(l)), () => deviceLists[kind]);
};

export const isSystemDefault = (deviceId: string | null | undefined) => !deviceId || SYSTEM_DEFAULT_IDS.has(deviceId);

export const cameraConstraint = (deviceId: string | null | undefined): ConstrainDOMString | undefined => (isSystemDefault(deviceId) ? undefined : { exact: deviceId! });

export const micConstraint = (deviceId: string | null | undefined): ConstrainDOMString | undefined => {
  if (!isSystemDefault(deviceId)) return { exact: deviceId! };
  return BROWSER_RANKS_DEVICES ? { exact: "default" } : undefined;
};

export const physicalDevices = (devices: DeviceOption[]) => devices.filter((d) => !SYSTEM_DEFAULT_IDS.has(d.deviceId));

export const systemDefaultLabel = (devices: DeviceOption[]) => {
  const entry = devices.find((d) => d.deviceId === "default");
  return entry ? entry.label.replace(DEFAULT_LABEL_PREFIX, "") : null;
};

export const deviceLabel = (kind: DeviceKind, deviceId: string | null | undefined, lists: DeviceLists = deviceLists) => {
  const devices = lists[kind];
  if (isSystemDefault(deviceId)) {
    const label = kind === "videoinput" ? physicalDevices(devices)[0]?.label : systemDefaultLabel(devices);
    return label ? `Padrão do sistema (${label})` : "Padrão do sistema";
  }
  return devices.find((d) => d.deviceId === deviceId)?.label ?? "Dispositivo escolhido";
};

type SinkableAudioContext = AudioContext & { setSinkId?: (sinkId: string) => Promise<void> };

export const setContextSink = async (context: AudioContext, deviceId: string | null) => {
  const sinkable = context as SinkableAudioContext;
  if (!sinkable.setSinkId) return;
  await sinkable.setSinkId(isSystemDefault(deviceId) ? "" : deviceId!).catch(() => sinkable.setSinkId!("").catch(() => undefined));
};

export interface MicMeter {
  stop: () => void;
}

export const startMicMeter = async (deviceId: string | undefined, onLevel: (level: number) => void): Promise<MicMeter> => {
  const stream = await navigator.mediaDevices.getUserMedia({ audio: { deviceId: micConstraint(deviceId) } });
  const ctx = new AudioContext();
  const source = ctx.createMediaStreamSource(stream);
  const analyser = ctx.createAnalyser();
  analyser.fftSize = 512;
  source.connect(analyser);
  const data = new Float32Array(analyser.fftSize);
  let raf = 0;
  const tick = () => {
    analyser.getFloatTimeDomainData(data);
    let sum = 0;
    for (const v of data) sum += v * v;
    const rms = Math.sqrt(sum / data.length);
    onLevel(Math.min(1, rms * 4));
    raf = requestAnimationFrame(tick);
  };
  tick();
  return {
    stop: () => {
      cancelAnimationFrame(raf);
      source.disconnect();
      stream.getTracks().forEach((t) => t.stop());
      void ctx.close();
    },
  };
};

export const startCameraPreview = async (deviceId: string | undefined, video: HTMLVideoElement) => {
  const stream = await navigator.mediaDevices.getUserMedia({ video: deviceId ? { deviceId: { exact: deviceId }, width: 640, height: 360 } : { width: 640, height: 360 } });
  video.srcObject = stream;
  await video.play().catch(() => undefined);
  return () => {
    stream.getTracks().forEach((t) => t.stop());
    video.srcObject = null;
  };
};
