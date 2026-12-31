import { contextBridge, ipcRenderer } from "electron";
import type { InstallerTarget } from "@parrot/shared";

export interface CaptureSource {
  id: string;
  name: string;
  kind: "screen" | "window";
  thumbnail: string;
  appIcon: string | null;
}

export interface SourceList {
  sources: CaptureSource[];
  blocked: boolean;
}

export interface ScreenCapabilities {
  audio: { supported: boolean; reason: string | null; note: string | null };
  livePreview: boolean;
}

export interface ShareBarState {
  sourceName: string;
  sourceKind: "screen" | "window";
  audio: boolean;
  qualityLabel: string;
}

export type ShareBarAction = "stop" | "switch" | "focus";

export type ScreenPermissionStatus = "granted" | "denied" | "not-determined" | "restricted" | "unknown";

export type UpdateStatus = "unsupported" | "idle" | "checking" | "downloading" | "ready" | "error";

export interface UpdateState {
  status: UpdateStatus;
  currentVersion: string;
  version: string | null;
  percent: number;
  message: string | null;
  installer: InstallerTarget | null;
}

export interface UpdateSession {
  serverUrl: string;
  token: string;
}

export interface AppConfig {
  defaultServerUrl: string;
  platform: NodeJS.Platform;
  version: string;
  isPackaged: boolean;
}

const subscribe = <T>(channel: string, handler: (payload: T) => void) => {
  const listener = (_e: Electron.IpcRendererEvent, payload: T) => handler(payload);
  ipcRenderer.on(channel, listener);
  return () => {
    ipcRenderer.removeListener(channel, listener);
  };
};

const api = {
  getConfig: (): Promise<AppConfig> => ipcRenderer.invoke("app:config"),
  openExternal: (url: string): Promise<void> => ipcRenderer.invoke("shell:openExternal", url),
  listSources: (): Promise<SourceList> => ipcRenderer.invoke("sources:list"),
  preselectSource: (sourceId: string | null, withAudio: boolean): Promise<void> => ipcRenderer.invoke("screen-share:preselect", sourceId, withAudio),
  screenCapabilities: (): Promise<ScreenCapabilities> => ipcRenderer.invoke("screen:capabilities"),
  onDeepLink: (handler: (url: string) => void) => subscribe("deep-link", handler),
  setShortcuts: (bindings: Record<string, string>): Promise<Record<string, boolean>> => ipcRenderer.invoke("shortcuts:set", bindings),
  onShortcut: (handler: (action: string) => void) => subscribe("shortcut", handler),
  watchDictation: (on: boolean): Promise<void> => ipcRenderer.invoke("dictation:watch", on),
  onDictation: (handler: (active: boolean) => void) => subscribe("dictation", handler),
  screenPermission: (): Promise<ScreenPermissionStatus> => ipcRenderer.invoke("screen:permission"),
  openScreenPermissionSettings: (): Promise<void> => ipcRenderer.invoke("screen:openPermissionSettings"),
  relaunch: (): Promise<void> => ipcRenderer.invoke("app:relaunch"),
  setShareBar: (state: ShareBarState | null): Promise<void> => ipcRenderer.invoke("share-bar:set", state),
  onShareBarState: (handler: (state: ShareBarState | null) => void) => subscribe("share-bar:state", handler),
  shareBarAction: (action: ShareBarAction): Promise<void> => ipcRenderer.invoke("share-bar:action", action),
  onShareBarAction: (handler: (action: ShareBarAction) => void) => subscribe("share-bar:action", handler),
  updateState: (): Promise<UpdateState> => ipcRenderer.invoke("update:state"),
  setUpdateSession: (session: UpdateSession | null): Promise<void> => ipcRenderer.invoke("update:session", session),
  checkForUpdate: (): Promise<void> => ipcRenderer.invoke("update:check"),
  installUpdate: (): Promise<void> => ipcRenderer.invoke("update:install"),
  onUpdateState: (handler: (state: UpdateState) => void) => subscribe("update:state", handler),
};

export type ParrotApi = typeof api;

contextBridge.exposeInMainWorld("parrot", api);
