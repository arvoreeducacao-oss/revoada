import { app, BrowserWindow, desktopCapturer, globalShortcut, ipcMain, Menu, net, protocol, screen, session, shell, nativeImage, systemPreferences } from "electron";
import { spawn, type ChildProcess } from "node:child_process";
import { existsSync } from "node:fs";
import { release } from "node:os";
import { join, posix } from "node:path";
import { pathToFileURL } from "node:url";
import { DEEP_LINK_SCHEME } from "@parrot/shared";
import { setupUpdater } from "./updater";

const DEFAULT_SERVER_URL = app.isPackaged ? __REVOADA_SERVER_URL__ : "http://localhost:4000";
const ASSETS_SCHEME = "parrot-assets";
const EMBED_URL_PATTERNS = ["https://www.youtube.com/*", "https://www.youtube-nocookie.com/*"];
const LINUX_WINDOW_CLASS = "parrot";

if (process.platform === "linux") {
  const userData = app.getPath("userData");
  app.setName(LINUX_WINDOW_CLASS);
  app.setPath("userData", userData);
}

protocol.registerSchemesAsPrivileged([{ scheme: ASSETS_SCHEME, privileges: { standard: true, secure: true, supportFetchAPI: true, corsEnabled: true } }]);

app.commandLine.appendSwitch("enable-features", "WebRTCPipeWireCapturer,VaapiVideoEncoder,VaapiVideoDecoder,PlatformHEVCEncoderSupport");
app.commandLine.appendSwitch("ignore-gpu-blocklist");
app.commandLine.appendSwitch("autoplay-policy", "no-user-gesture-required");

let mainWindow: BrowserWindow | null = null;
let pendingDeepLink: string | null = null;
let preselectedSource: { sourceId: string; withAudio: boolean } | null = null;
let cachedSources: Electron.DesktopCapturerSource[] = [];
let shareBar: BrowserWindow | null = null;
let shareBarState: unknown = null;
let dictationWatch: ChildProcess | null = null;

const SHARE_BAR_SIZE = { width: 560, height: 60 };

const sourceLabel = (name: string) => name.replace(/^Screen (\d+)$/, "Tela $1").replace(/^Entire screen$/i, "Tela inteira");

const gotLock = app.requestSingleInstanceLock();
if (!gotLock) app.quit();

if (process.defaultApp && process.argv.length >= 2) {
  app.setAsDefaultProtocolClient(DEEP_LINK_SCHEME, process.execPath, [join(process.argv[1]!)]);
} else {
  app.setAsDefaultProtocolClient(DEEP_LINK_SCHEME);
}

const extractDeepLink = (argv: string[]) => argv.find((arg) => arg.startsWith(`${DEEP_LINK_SCHEME}://`)) ?? null;

const deliverDeepLink = (url: string) => {
  if (!mainWindow) {
    pendingDeepLink = url;
    return;
  }
  if (mainWindow.isMinimized()) mainWindow.restore();
  mainWindow.focus();
  mainWindow.webContents.send("deep-link", url);
};

const loadRenderer = (window: BrowserWindow, hash?: string) => {
  if (process.env.ELECTRON_RENDERER_URL) {
    window.loadURL(hash ? `${process.env.ELECTRON_RENDERER_URL}#${hash}` : process.env.ELECTRON_RENDERER_URL);
  } else {
    window.loadFile(join(__dirname, "../renderer/index.html"), hash ? { hash } : undefined);
  }
};

interface ScreenAudioPlan {
  supported: boolean;
  reason: string | null;
  note: string | null;
  device: "loopback" | "loopbackWithoutChrome";
}

const screenAudioPlan = (): ScreenAudioPlan => {
  const [major = 0, , build = 0] = release().split(".").map(Number);
  if (process.platform === "darwin") {
    if (major < 22) return { supported: false, reason: "O áudio da tela precisa do macOS 13 ou mais novo.", note: null, device: "loopback" };
    return { supported: true, reason: null, note: null, device: "loopbackWithoutChrome" };
  }
  if (process.platform === "win32") {
    if (build >= 20348) return { supported: true, reason: null, note: null, device: "loopbackWithoutChrome" };
    return { supported: true, reason: null, note: "Nesta versão do Windows vai todo o som do computador, inclusive as vozes da sala. Use fone para ninguém ouvir eco.", device: "loopback" };
  }
  return { supported: true, reason: null, note: "No Linux vai todo o som do computador, inclusive as vozes da sala. Use fone para ninguém ouvir eco.", device: "loopback" };
};

const dictationWatchPath = () => (app.isPackaged ? join(process.resourcesPath, "dictation-watch") : join(__dirname, "../../native-bin/dictation-watch"));

const stopDictationWatch = () => {
  dictationWatch?.kill();
  dictationWatch = null;
};

const startDictationWatch = () => {
  const path = dictationWatchPath();
  if (dictationWatch || process.platform !== "darwin" || !existsSync(path)) return;
  const child = spawn(path, __REVOADA_DICTATION_APPS__, { stdio: ["pipe", "pipe", "ignore"] });
  dictationWatch = child;
  child.stdout?.setEncoding("utf8").on("data", (chunk: string) => {
    const last = chunk.trim().split("\n").pop();
    if (last) mainWindow?.webContents.send("dictation", last === "1");
  });
  child.on("error", () => undefined);
  child.on("exit", () => {
    if (dictationWatch === child) dictationWatch = null;
    mainWindow?.webContents.send("dictation", false);
  });
};

const openShareBar = (state: unknown) => {
  shareBarState = state;
  if (shareBar) {
    shareBar.webContents.send("share-bar:state", state);
    if (!shareBar.isVisible()) shareBar.showInactive();
    return;
  }
  const { workArea } = screen.getDisplayNearestPoint(screen.getCursorScreenPoint());
  shareBar = new BrowserWindow({
    ...SHARE_BAR_SIZE,
    x: Math.round(workArea.x + (workArea.width - SHARE_BAR_SIZE.width) / 2),
    y: workArea.y + 12,
    frame: false,
    transparent: true,
    resizable: false,
    minimizable: false,
    maximizable: false,
    fullscreenable: false,
    skipTaskbar: true,
    hasShadow: false,
    alwaysOnTop: true,
    show: false,
    title: "Revoada · compartilhando",
    webPreferences: {
      preload: join(__dirname, "../preload/index.js"),
      contextIsolation: true,
      sandbox: false,
    },
  });
  shareBar.setAlwaysOnTop(true, "screen-saver");
  shareBar.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
  shareBar.setContentProtection(true);
  shareBar.on("closed", () => (shareBar = null));
  shareBar.webContents.on("did-finish-load", () => {
    shareBar?.webContents.send("share-bar:state", shareBarState);
    shareBar?.showInactive();
  });
  loadRenderer(shareBar, "share-bar");
};

const closeShareBar = () => {
  shareBarState = null;
  shareBar?.close();
  shareBar = null;
};

const focusMainWindow = () => {
  if (!mainWindow) return;
  if (mainWindow.isMinimized()) mainWindow.restore();
  mainWindow.show();
  mainWindow.focus();
};

const createWindow = () => {
  mainWindow = new BrowserWindow({
    width: 1280,
    height: 800,
    minWidth: 940,
    minHeight: 600,
    show: false,
    backgroundColor: "#131215",
    title: "Revoada",
    icon: nativeImage.createFromPath(join(__dirname, "../../build/icon.png")),
    titleBarStyle: process.platform === "darwin" ? "hiddenInset" : "default",
    trafficLightPosition: { x: 24, y: 34 },
    webPreferences: {
      preload: join(__dirname, "../preload/index.js"),
      contextIsolation: true,
      sandbox: false,
    },
  });

  mainWindow.once("ready-to-show", () => mainWindow?.show());
  mainWindow.on("closed", () => {
    mainWindow = null;
    closeShareBar();
  });

  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:/.test(url)) shell.openExternal(url);
    return { action: "deny" };
  });

  loadRenderer(mainWindow);

  mainWindow.webContents.on("did-finish-load", () => {
    if (pendingDeepLink) {
      mainWindow?.webContents.send("deep-link", pendingDeepLink);
      pendingDeepLink = null;
    }
  });
};

app.on("second-instance", (_event, argv) => {
  const url = extractDeepLink(argv);
  if (url) deliverDeepLink(url);
  else if (mainWindow) {
    if (mainWindow.isMinimized()) mainWindow.restore();
    mainWindow.focus();
  }
});

app.on("open-url", (event, url) => {
  event.preventDefault();
  deliverDeepLink(url);
});

app.whenReady().then(() => {
  if (process.platform !== "darwin") Menu.setApplicationMenu(null);
  const assetsDir = process.env.ELECTRON_RENDERER_URL ? join(__dirname, "../../src/renderer/public") : join(__dirname, "../renderer");
  protocol.handle(ASSETS_SCHEME, async (request) => {
    const { host, pathname } = new URL(request.url);
    const relative = posix.normalize(`${host}${decodeURIComponent(pathname)}`);
    if (relative.startsWith("../") || relative.startsWith("/")) return new Response(null, { status: 403 });
    const file = await net.fetch(pathToFileURL(join(assetsDir, relative)).toString());
    return new Response(file.body, { status: file.status, headers: { "Content-Type": "application/octet-stream", "Access-Control-Allow-Origin": "*" } });
  });
  session.defaultSession.webRequest.onBeforeSendHeaders({ urls: EMBED_URL_PATTERNS }, (details, callback) => {
    const requestHeaders = { ...details.requestHeaders };
    if (details.resourceType === "subFrame" && !requestHeaders.Referer) requestHeaders.Referer = `${DEFAULT_SERVER_URL}/`;
    callback({ requestHeaders });
  });
  session.defaultSession.setDisplayMediaRequestHandler((request, callback) => {
    const choice = preselectedSource;
    preselectedSource = null;
    const source = choice ? cachedSources.find((s) => s.id === choice.sourceId) : undefined;
    if (!choice || !source) {
      callback({});
      return;
    }
    const plan = screenAudioPlan();
    if (!choice.withAudio || !request.audioRequested || !plan.supported) {
      callback({ video: source });
      return;
    }
    callback({ video: source, audio: plan.device as Electron.Streams["audio"] });
  });

  session.defaultSession.setPermissionRequestHandler((_wc, permission, callback) => {
    callback(["media", "display-capture", "notifications", "clipboard-read", "fullscreen", "pointerLock"].includes(permission));
  });

  ipcMain.handle("app:config", () => ({
    defaultServerUrl: process.env.PARROT_SERVER_URL ?? DEFAULT_SERVER_URL,
    platform: process.platform,
    version: app.getVersion(),
    isPackaged: app.isPackaged,
  }));

  ipcMain.handle("shell:openExternal", (_e, url: string) => {
    if (/^https?:\/\//.test(url)) return shell.openExternal(url);
  });

  ipcMain.handle("sources:list", async () => {
    try {
      const shareBarSourceId = shareBar?.getMediaSourceId();
      const sources = await desktopCapturer.getSources({ types: ["screen", "window"], thumbnailSize: { width: 384, height: 216 }, fetchWindowIcons: true });
      cachedSources = sources.filter((source) => source.id !== shareBarSourceId);
    } catch {
      cachedSources = [];
      return { sources: [], blocked: true };
    }
    return {
      blocked: false,
      sources: cachedSources.map((source) => ({
        id: source.id,
        name: source.id.startsWith("screen") ? sourceLabel(source.name) : source.name,
        kind: source.id.startsWith("screen") ? "screen" : "window",
        thumbnail: source.thumbnail.toDataURL(),
        appIcon: source.appIcon?.toDataURL() ?? null,
      })),
    };
  });

  ipcMain.handle("screen:capabilities", () => {
    const { device, ...audio } = screenAudioPlan();
    return { audio, livePreview: !(process.platform === "linux" && process.env.XDG_SESSION_TYPE === "wayland") };
  });

  ipcMain.handle("app:relaunch", () => {
    app.relaunch();
    app.exit(0);
  });

  ipcMain.handle("share-bar:set", (_e, state: unknown) => {
    if (state) openShareBar(state);
    else closeShareBar();
  });

  ipcMain.handle("share-bar:action", (_e, action: string) => {
    if (action === "focus" || action === "switch") focusMainWindow();
    if (action === "stop" || action === "switch") mainWindow?.webContents.send("share-bar:action", action);
  });

  ipcMain.handle("shortcuts:set", (_e, bindings: Record<string, string>) => {
    globalShortcut.unregisterAll();
    const registered: Record<string, boolean> = {};
    for (const [action, accelerator] of Object.entries(bindings)) {
      if (!accelerator) continue;
      try {
        registered[action] = globalShortcut.register(accelerator, () => mainWindow?.webContents.send("shortcut", action));
      } catch {
        registered[action] = false;
      }
    }
    return registered;
  });

  ipcMain.handle("dictation:watch", (_e, on: boolean) => (on ? startDictationWatch() : stopDictationWatch()));

  ipcMain.handle("screen:permission", () => {
    if (process.platform !== "darwin") return "granted";
    return systemPreferences.getMediaAccessStatus("screen");
  });

  ipcMain.handle("screen:openPermissionSettings", async () => {
    if (process.platform !== "darwin") return;
    await desktopCapturer.getSources({ types: ["screen"], thumbnailSize: { width: 1, height: 1 } }).catch(() => []);
    await shell.openExternal("x-apple.systempreferences:com.apple.preference.security?Privacy_ScreenCapture");
  });

  ipcMain.handle("screen-share:preselect", (_e, sourceId: string | null, withAudio: boolean) => {
    preselectedSource = sourceId ? { sourceId, withAudio } : null;
  });

  setupUpdater();
  const initialLink = extractDeepLink(process.argv);
  if (initialLink) pendingDeepLink = initialLink;
  createWindow();

  app.on("activate", () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on("will-quit", () => {
  globalShortcut.unregisterAll();
  stopDictationWatch();
});

app.on("window-all-closed", () => {
  if (process.platform !== "darwin") app.quit();
});
