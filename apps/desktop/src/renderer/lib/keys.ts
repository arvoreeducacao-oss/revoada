import { useEffect, useRef } from "react";

export type Command = "mic" | "camera" | "call" | "hand" | "bubble" | "room" | "search" | "help";
type Combo = { key: string; shift: boolean };
type Pressed = Pick<KeyboardEvent, "key" | "metaKey" | "ctrlKey" | "altKey" | "shiftKey">;

const COMBOS: Record<Command, Combo> = {
  mic: { key: "d", shift: false },
  camera: { key: "e", shift: false },
  call: { key: "h", shift: true },
  hand: { key: "l", shift: true },
  bubble: { key: "b", shift: false },
  room: { key: "b", shift: true },
  search: { key: "k", shift: false },
  help: { key: "/", shift: false },
};

export const COMMAND_LABELS: Record<Command, string> = {
  mic: "Ligar ou desligar o microfone",
  camera: "Ligar ou desligar a câmera",
  call: "Entrar na sala ou sair dela",
  hand: "Levantar ou abaixar a mão",
  bubble: "Abrir uma bolha",
  room: "Voltar da bolha para a sala",
  search: "Buscar uma conversa",
  help: "Ver os atalhos",
};

export const onMac = /mac|iphone|ipad/i.test(globalThis.navigator?.platform ?? "");

export const commandFor = (pressed: Pressed, mac = onMac): Command | null => {
  const held = mac ? pressed.metaKey && !pressed.ctrlKey : pressed.ctrlKey && !pressed.metaKey;
  if (!held || pressed.altKey) return null;
  const key = pressed.key.toLowerCase();
  const match = (Object.entries(COMBOS) as [Command, Combo][]).find(([, combo]) => combo.key === key && (key === "/" || combo.shift === pressed.shiftKey));
  return match?.[0] ?? null;
};

export const keysOf = (command: Command, mac = onMac) => {
  const { key, shift } = COMBOS[command];
  const letter = key.toUpperCase();
  return mac ? `${shift ? "⇧" : ""}⌘${letter}` : ["Ctrl", ...(shift ? ["Shift"] : []), letter].join("+");
};

export const ariaKeysOf = (command: Command, mac = onMac) => {
  const { key, shift } = COMBOS[command];
  return [mac ? "Meta" : "Control", ...(shift ? ["Shift"] : []), key.toUpperCase()].join("+");
};

export const keyProps = (command: Command | undefined) => (command ? { "data-keys": keysOf(command), "aria-keyshortcuts": ariaKeysOf(command) } : {});

export const useCommands = (handlers: Partial<Record<Command, () => void>>) => {
  const latest = useRef(handlers);
  latest.current = handlers;
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.defaultPrevented) return;
      const command = commandFor(event);
      const run = command && latest.current[command];
      if (!run) return;
      event.preventDefault();
      if (!event.repeat) run();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);
};
