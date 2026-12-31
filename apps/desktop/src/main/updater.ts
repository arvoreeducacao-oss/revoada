import { app, BrowserWindow, ipcMain } from "electron";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { autoUpdater } from "electron-updater";
import { INSTALLER_FILES_PATH, type InstallerTarget } from "@parrot/shared";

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

const HOME_SERVER = process.env.PARROT_SERVER_URL ?? __REVOADA_SERVER_URL__;
const FEED = process.env.PARROT_UPDATE_URL ?? `${HOME_SERVER}${INSTALLER_FILES_PATH}`;
const FIRST_CHECK_DELAY_MS = 15_000;
const CHECK_INTERVAL_MS = 60 * 60 * 1000;
const HIDE_BEFORE_ROOT_INSTALL_MS = 300;

const linuxPackageType = () => {
  const marker = join(process.resourcesPath, "package-type");
  if (!existsSync(marker)) return "appimage";
  return readFileSync(marker, "utf8").trim() || "appimage";
};

const installNeedsRoot = () => process.platform === "linux" && linuxPackageType() !== "appimage";

const ownInstaller = (): InstallerTarget => {
  if (process.platform === "darwin") return process.arch === "arm64" ? "mac-arm64" : "mac-x64";
  const kind = linuxPackageType();
  return kind === "deb" || kind === "rpm" ? `linux-${kind}` : "linux-appimage";
};

let state: UpdateState = {
  status: app.isPackaged ? "idle" : "unsupported",
  currentVersion: app.getVersion(),
  version: null,
  percent: 0,
  message: null,
  installer: app.isPackaged ? ownInstaller() : null,
};

const broadcast = () => {
  for (const window of BrowserWindow.getAllWindows()) {
    if (!window.isDestroyed()) window.webContents.send("update:state", state);
  }
};

const setState = (patch: Partial<UpdateState>) => {
  state = { ...state, ...patch };
  broadcast();
};

const friendlyError = (error: Error) => {
  const text = error.message ?? String(error);
  if (/code signature|not signed|Could not get code signature/i.test(text)) return "Esta versão da Revoada não é assinada, então o Mac não deixa trocar sozinho. Baixe o instalador novo.";
  if (/ENOTFOUND|ECONNREFUSED|ETIMEDOUT|net::ERR/i.test(text)) return "Sem conexão com o servidor de downloads. Tente de novo mais tarde.";
  if (/\b401\b/.test(text)) return "Saia e entre de novo na Revoada para ela voltar a procurar versão nova.";
  if (/\b40[34]\b/.test(text)) return "Ainda não há versão publicada para este sistema.";
  if (/sha512|checksum/i.test(text)) return "O arquivo baixado veio corrompido. Tente de novo.";
  const firstLine = text.split("\n")[0]!.trim();
  return firstLine.length > 160 ? `${firstLine.slice(0, 157)}…` : firstLine;
};

let signedIn = false;
let firstCheck: NodeJS.Timeout | null = null;

const check = async () => {
  if (!signedIn || state.status === "unsupported" || state.status === "checking" || state.status === "downloading" || state.status === "ready") return;
  setState({ status: "checking", message: null });
  try {
    await autoUpdater.checkForUpdates();
  } catch (error) {
    setState({ status: "error", message: friendlyError(error as Error) });
  }
};

const follow = (session: UpdateSession | null) => {
  if (firstCheck) clearTimeout(firstCheck);
  signedIn = session?.serverUrl === HOME_SERVER;
  autoUpdater.requestHeaders = signedIn ? { authorization: `Bearer ${session!.token}` } : null;
  firstCheck = signedIn ? setTimeout(check, FIRST_CHECK_DELAY_MS) : null;
  if (session && !signedIn) setState({ status: "error", message: `Este app só recebe versão nova por ${HOME_SERVER}.` });
};

export const setupUpdater = () => {
  ipcMain.handle("update:state", () => state);
  ipcMain.handle("update:check", () => check());
  ipcMain.handle("update:session", (_e, session: UpdateSession | null) => {
    if (state.status !== "unsupported") follow(session);
  });
  ipcMain.handle("update:install", () => {
    if (state.status !== "ready") return;
    if (!installNeedsRoot()) {
      setImmediate(() => autoUpdater.quitAndInstall());
      return;
    }
    const windows = BrowserWindow.getAllWindows().filter((window) => !window.isDestroyed() && window.isVisible());
    for (const window of windows) window.hide();
    setTimeout(() => {
      autoUpdater.quitAndInstall();
      if (state.status !== "error") return;
      for (const window of windows) if (!window.isDestroyed()) window.show();
    }, HIDE_BEFORE_ROOT_INSTALL_MS);
  });

  if (state.status === "unsupported") return;

  autoUpdater.setFeedURL({ provider: "generic", url: FEED, useMultipleRangeRequest: false });
  autoUpdater.autoDownload = true;
  autoUpdater.autoInstallOnAppQuit = !installNeedsRoot();
  autoUpdater.allowDowngrade = false;
  autoUpdater.logger = null;

  autoUpdater.on("update-not-available", () => setState({ status: "idle", version: null, percent: 0 }));
  autoUpdater.on("update-available", (info) => setState({ status: "downloading", version: info.version, percent: 0 }));
  autoUpdater.on("download-progress", (progress) => setState({ status: "downloading", percent: Math.round(progress.percent) }));
  autoUpdater.on("update-downloaded", (info) => setState({ status: "ready", version: info.version, percent: 100 }));
  autoUpdater.on("error", (error) => setState({ status: "error", message: friendlyError(error) }));

  setInterval(check, CHECK_INTERVAL_MS);
};
