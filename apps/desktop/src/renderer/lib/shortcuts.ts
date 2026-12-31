import { useSyncExternalStore } from "react";

export type ShortcutAction = "toggleMic" | "toggleDeafen" | "leaveVoice" | "toggleSoundboard" | "toggleCamera" | "toggleHand";

export const SHORTCUT_LABELS: Record<ShortcutAction, string> = {
  toggleMic: "Silenciar / ativar microfone",
  toggleDeafen: "Ensurdecer / ouvir de novo",
  toggleCamera: "Ligar / desligar câmera",
  toggleHand: "Levantar / abaixar a mão",
  leaveVoice: "Sair da sala de voz",
  toggleSoundboard: "Abrir / fechar soundboard",
};

const STORAGE_KEY = "parrot.shortcuts";
type Bindings = Partial<Record<ShortcutAction, string>>;

let bindings: Bindings = (() => {
  try {
    return JSON.parse(localStorage.getItem(STORAGE_KEY) ?? "{}");
  } catch {
    return {};
  }
})();
let failed: Partial<Record<ShortcutAction, boolean>> = {};
let snapshot = { bindings, failed };
const listeners = new Set<() => void>();
const emit = () => {
  snapshot = { bindings, failed };
  listeners.forEach((l) => l());
};
export const useShortcuts = () => useSyncExternalStore((l) => (listeners.add(l), () => listeners.delete(l)), () => snapshot);

export const applyShortcuts = async () => {
  const registered = await window.parrot.setShortcuts(Object.fromEntries(Object.entries(bindings).filter(([, v]) => v)) as Record<string, string>);
  failed = Object.fromEntries(Object.entries(bindings).filter(([action, acc]) => acc && registered[action] === false).map(([action]) => [action, true]));
  emit();
};

export const setShortcut = async (action: ShortcutAction, accelerator: string | null) => {
  bindings = { ...bindings, [action]: accelerator ?? undefined };
  localStorage.setItem(STORAGE_KEY, JSON.stringify(bindings));
  await applyShortcuts();
};

const KEY_NAMES: Record<string, string> = { " ": "Space", ArrowUp: "Up", ArrowDown: "Down", ArrowLeft: "Left", ArrowRight: "Right", Escape: "Esc", "+": "Plus" };

export const acceleratorFromEvent = (event: KeyboardEvent, isMac: boolean): string | null => {
  if (["Control", "Shift", "Alt", "Meta"].includes(event.key)) return null;
  const parts: string[] = [];
  if (event.ctrlKey) parts.push(isMac ? "Control" : "Ctrl");
  if (event.metaKey) parts.push(isMac ? "Cmd" : "Super");
  if (event.altKey) parts.push("Alt");
  if (event.shiftKey) parts.push("Shift");
  let key = event.key;
  if (KEY_NAMES[key]) key = KEY_NAMES[key]!;
  else if (/^F\d{1,2}$/.test(key)) key = key.toUpperCase();
  else if (key.length === 1) key = key.toUpperCase();
  else if (/^Key[A-Z]$/.test(event.code)) key = event.code.slice(3);
  if (parts.length === 0 && !/^F\d{1,2}$/.test(key)) return null;
  parts.push(key);
  return parts.join("+");
};
