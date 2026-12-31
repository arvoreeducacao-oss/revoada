import { useSyncExternalStore } from "react";
import type { UpdateState } from "../../preload";

type InstallPromptEvent = Event & {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
};

export type InstallHint = "prompt" | "ios" | "none";

const UPDATE_INTERVAL_MS = 60 * 60 * 1000;
const RELOAD_FALLBACK_MS = 3000;
const PRECACHE_ANSWER_MS = 1000;
const WAITING_VERSION = "nova";

let registration: ServiceWorkerRegistration | null = null;
let installEvent: InstallPromptEvent | null = null;
let state: UpdateState = { status: "idle", currentVersion: __PARROT_WEB_VERSION__, version: null, percent: 0, message: null, installer: null };

const updateListeners = new Set<(next: UpdateState) => void>();
const installListeners = new Set<() => void>();

const publish = (next: Partial<UpdateState>) => {
  state = { ...state, ...next };
  updateListeners.forEach((listener) => listener(state));
};

const notifyInstall = () => installListeners.forEach((listener) => listener());

export const isStandalone = () =>
  window.matchMedia("(display-mode: standalone)").matches || (navigator as Navigator & { standalone?: boolean }).standalone === true;

const isIos = () =>
  /iphone|ipad|ipod/i.test(navigator.userAgent) ||
  (/macintosh/i.test(navigator.userAgent) && navigator.maxTouchPoints > 1 && !("onbeforeinstallprompt" in window));

export const installHint = (): InstallHint => {
  if (isStandalone() || "ReactNativeWebView" in window) return "none";
  if (installEvent) return "prompt";
  return isIos() ? "ios" : "none";
};

export const promptInstall = async () => {
  if (!installEvent) return;
  await installEvent.prompt();
  await installEvent.userChoice;
  installEvent = null;
  notifyInstall();
};

const runningBundle = () => document.querySelector<HTMLScriptElement>("script[type=module][src]")?.getAttribute("src") ?? "";

const askPrecache = (worker: ServiceWorker) =>
  new Promise<string[]>((resolve) => {
    const channel = new MessageChannel();
    const timer = setTimeout(() => resolve([]), PRECACHE_ANSWER_MS);
    channel.port1.onmessage = (event) => {
      clearTimeout(timer);
      resolve(Array.isArray(event.data) ? (event.data as string[]) : []);
    };
    worker.postMessage("precache", [channel.port2]);
  });

const announceWaiting = async (worker: ServiceWorker) => {
  const precache = await askPrecache(worker);
  if (precache.includes(runningBundle())) return;
  publish({ status: "ready", version: WAITING_VERSION });
};

const watchRegistration = (current: ServiceWorkerRegistration) => {
  if (current.waiting) void announceWaiting(current.waiting);
  current.addEventListener("updatefound", () => {
    const installing = current.installing;
    if (!installing) return;
    installing.addEventListener("statechange", () => {
      if (installing.state === "installed" && navigator.serviceWorker.controller) void announceWaiting(installing);
      else if (installing.state === "activated") publish({ status: "idle", version: null });
    });
  });
};

export const startPwa = () => {
  window.addEventListener("beforeinstallprompt", (event) => {
    event.preventDefault();
    installEvent = event as InstallPromptEvent;
    notifyInstall();
  });
  window.addEventListener("appinstalled", () => {
    installEvent = null;
    notifyInstall();
  });

  if (!("serviceWorker" in navigator) || !import.meta.env.PROD) {
    publish({ status: "unsupported", message: "Este navegador não guarda a Revoada pra abrir sem internet." });
    return;
  }

  void navigator.serviceWorker
    .register("/sw.js", { scope: "/" })
    .then((current) => {
      registration = current;
      watchRegistration(current);
      setInterval(() => void current.update().catch(() => undefined), UPDATE_INTERVAL_MS);
      document.addEventListener("visibilitychange", () => {
        if (!document.hidden) void current.update().catch(() => undefined);
      });
    })
    .catch(() => publish({ status: "unsupported", message: "Este navegador não guarda a Revoada pra abrir sem internet." }));
};

export const checkWebUpdate = async () => {
  if (!registration) return;
  publish({ status: "checking" });
  try {
    await registration.update();
  } catch {
    publish({ status: "idle", version: null });
    return;
  }
  if (registration.waiting) await announceWaiting(registration.waiting);
  if (state.status === "checking") publish({ status: "idle", version: null });
};

export const installWebUpdate = async () => {
  const waiting = registration?.waiting;
  if (!waiting) {
    location.reload();
    return;
  }
  navigator.serviceWorker.addEventListener("controllerchange", () => location.reload(), { once: true });
  waiting.postMessage("skipWaiting");
  setTimeout(() => location.reload(), RELOAD_FALLBACK_MS);
};

export const webUpdateState = () => state;

export const onWebUpdateState = (handler: (next: UpdateState) => void) => {
  updateListeners.add(handler);
  return () => {
    updateListeners.delete(handler);
  };
};

export const useInstallHint = () =>
  useSyncExternalStore(
    (listener) => (installListeners.add(listener), () => installListeners.delete(listener)),
    installHint,
  );
