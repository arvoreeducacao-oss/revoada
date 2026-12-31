import type { ParrotApi } from "../../preload/index";
import { checkWebUpdate, installWebUpdate, onWebUpdateState, startPwa, webUpdateState } from "./pwa";

declare global {
  interface Window {
    PARROT_WEB?: boolean;
  }
}

const WEB_KEY_ALIASES: Record<string, string> = { Ctrl: "Control", Control: "Control", Cmd: "Meta", Super: "Meta", Alt: "Alt", Shift: "Shift", Space: " ", Esc: "Escape", Plus: "+" };

const acceleratorMatches = (accelerator: string, event: KeyboardEvent) => {
  const parts = accelerator.split("+").map((p) => WEB_KEY_ALIASES[p] ?? p);
  const key = parts[parts.length - 1]!;
  const mods = new Set(parts.slice(0, -1));
  if (mods.has("Control") !== event.ctrlKey || mods.has("Meta") !== event.metaKey || mods.has("Alt") !== event.altKey || mods.has("Shift") !== event.shiftKey) return false;
  const pressed = event.key.length === 1 ? event.key.toUpperCase() : event.key;
  return pressed === key || event.code === `Key${key}` || (/^F\d{1,2}$/.test(key) && event.key === key);
};

const installWebShim = () => {
  if ((window as unknown as { parrot?: unknown }).parrot) return;
  window.PARROT_WEB = true;
  let bindings: Record<string, string> = {};
  const shortcutHandlers = new Set<(action: string) => void>();
  const deepLinkHandlers = new Set<(url: string) => void>();
  const pendingTokenFromHash = () => {
    const match = location.hash.match(/token=([A-Za-z0-9_-]+)/);
    if (!match) return null;
    history.replaceState(null, "", location.pathname + location.search);
    return match[1]!;
  };
  const pendingToken = pendingTokenFromHash();

  window.addEventListener("keydown", (event) => {
    const target = event.target as HTMLElement | null;
    if (target && (target.tagName === "INPUT" || target.tagName === "TEXTAREA" || target.isContentEditable)) return;
    for (const [action, accelerator] of Object.entries(bindings)) {
      if (accelerator && acceleratorMatches(accelerator, event)) {
        event.preventDefault();
        shortcutHandlers.forEach((h) => h(action));
      }
    }
  });

  const api: ParrotApi = {
    getConfig: async () => ({ defaultServerUrl: location.origin, platform: "linux" as NodeJS.Platform, version: __PARROT_WEB_VERSION__, isPackaged: true }),
    openExternal: async (url) => {
      if (/\/auth\/google(\?|$)/.test(url)) {
        location.assign(url + (url.includes("?") ? "&" : "?") + "client=web");
        return;
      }
      window.open(url, "_blank", "noopener");
    },
    listSources: async () => ({ sources: [], blocked: false }),
    preselectSource: async () => undefined,
    screenCapabilities: async () => ({ audio: { supported: true, reason: null, note: "No navegador, o áudio da aba vem junto quando você escolhe uma aba." }, livePreview: false }),
    onDeepLink: (handler) => {
      deepLinkHandlers.add(handler);
      if (pendingToken) setTimeout(() => handler(`parrot://auth?token=${pendingToken}`), 0);
      return () => deepLinkHandlers.delete(handler);
    },
    setShortcuts: async (next) => {
      bindings = next;
      return Object.fromEntries(Object.keys(next).map((k) => [k, true]));
    },
    onShortcut: (handler) => {
      shortcutHandlers.add(handler);
      return () => shortcutHandlers.delete(handler);
    },
    watchDictation: async () => undefined,
    onDictation: () => () => undefined,
    screenPermission: async () => "granted",
    openScreenPermissionSettings: async () => undefined,
    relaunch: async () => location.reload(),
    setShareBar: async () => undefined,
    onShareBarState: () => () => undefined,
    shareBarAction: async () => undefined,
    onShareBarAction: () => () => undefined,
    updateState: async () => webUpdateState(),
    setUpdateSession: async () => undefined,
    checkForUpdate: () => checkWebUpdate(),
    installUpdate: () => installWebUpdate(),
    onUpdateState: (handler) => onWebUpdateState(handler),
  };
  Object.defineProperty(window, "parrot", { value: api, configurable: false, writable: false });
  startPwa();
};

installWebShim();
