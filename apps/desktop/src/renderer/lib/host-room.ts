export type HostControl = "microphone" | "leave";

export interface HostRoom {
  title: string;
  people: string[];
  since: number;
  muted: boolean;
  connected: boolean;
}

interface Host {
  show: (room: HostRoom) => void;
  leave: () => void;
}

declare global {
  interface Window {
    toolsAppRoom?: Host;
  }
}

const READY = "toolsapproomready";
const CONTROL = "toolsapproomcontrol";

export const roomHost = () => window.toolsAppRoom ?? null;

export const onRoomHost = (listener: () => void) => {
  window.addEventListener(READY, listener);
  return () => window.removeEventListener(READY, listener);
};

export const onHostControl = (listener: (control: HostControl) => void) => {
  const hear = (event: Event) => {
    const control = (event as CustomEvent<unknown>).detail;
    if (control === "microphone" || control === "leave") listener(control);
  };
  window.addEventListener(CONTROL, hear);
  return () => window.removeEventListener(CONTROL, hear);
};
