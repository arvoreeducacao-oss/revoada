import { useSyncExternalStore } from "react";
import type { UpdateState } from "../../preload";
import { downloadInstaller } from "./installers";
import { dismissNotice, showNotice } from "./rooms";

let state: UpdateState = { status: "unsupported", currentVersion: "", version: null, percent: 0, message: null, installer: null };
const listeners = new Set<() => void>();
let announcedVersion: string | null = null;

const apply = (next: UpdateState) => {
  const becameReady = next.status === "ready" && next.version !== announcedVersion;
  const readyFellThrough = state.status === "ready" && next.status === "error";
  state = next;
  listeners.forEach((l) => l());
  if (becameReady) {
    announcedVersion = next.version;
  } else if (readyFellThrough) {
    dismissNotice();
    const { installer } = next;
    showNotice({ tone: "error", text: next.message ?? "Não deu para instalar a atualização.", ...(installer ? { action: { label: "Baixar instalador", run: () => void downloadInstaller(installer) } } : {}) });
  }
};

export const startUpdateWatch = () => {
  window.parrot.updateState().then(apply);
  return window.parrot.onUpdateState(apply);
};

export const checkForUpdate = () => window.parrot.checkForUpdate();
export const installUpdate = () => window.parrot.installUpdate();
export const useUpdateState = () => useSyncExternalStore((l) => (listeners.add(l), () => listeners.delete(l)), () => state);
