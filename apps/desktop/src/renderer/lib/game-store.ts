import { useSyncExternalStore } from "react";

let open = false;
const listeners = new Set<() => void>();

const set = (next: boolean) => {
  open = next;
  listeners.forEach((listener) => listener());
};

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
};

export const gameStore = { open: () => set(true), close: () => set(false) };

export const useGameStore = () => useSyncExternalStore(subscribe, () => open);
