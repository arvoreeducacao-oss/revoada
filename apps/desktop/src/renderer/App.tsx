import { useEffect, useState } from "react";
import { useAppState, setState } from "./lib/store";
import { connectSocket, login, openChannel, parseDeepLinkToken, storage } from "./lib/api";
import { openLinkedChannel, watchChannelLinks } from "./lib/channel-link";
import { useSharedContent, watchShares } from "./lib/shared-content";
import { useVoiceState, voice } from "./lib/voice";
import { preloadSounds } from "./lib/sounds";
import { playScheduledSound } from "./lib/soundboard";
import { ScreenPicker } from "./components/ScreenPicker";
import { SharePicker } from "./components/SharePicker";
import { Settings, type SettingsTab } from "./components/Settings";
import { useCommands } from "./lib/keys";
import { applyShortcuts } from "./lib/shortcuts";
import { startDictationWatch } from "./lib/dictation";
import { followVoiceMove, showNotice } from "./lib/rooms";
import { feelPoke } from "./lib/poke";
import { feelRaisedHands, startHandAutoLower } from "./lib/raised-hand";
import { feelWellnessChange, feelWellnessReminder } from "./lib/wellness";
import { feelKick } from "./lib/kick";
import { ProfileCardHost } from "./components/ProfileCard";
import { promptInstall, useInstallHint } from "./lib/pwa";
import { NoticeBar } from "./components/NoticeBar";
import { UpdateBanner } from "./components/UpdateBanner";
import { startUpdateWatch } from "./lib/update";
import { QuickSwitcher } from "./components/QuickSwitcher";
import { AnimatePresence, Backdrop, ModalBox } from "./components/Motion";
import { enterRoom, homeRoom, startBubbleWatch } from "./lib/bubbles";
import { Invites } from "./room/Invites";
import { Entry, Opening } from "./room/Entry";
import { usePhone } from "./room/model";
import { RoomShell } from "./room/RoomShell";
import "./news.css";

const INSTALL_NUDGE_KEY = "parrot.installNudge";
export const App = () => {
  const app = useAppState();
  const voiceState = useVoiceState();
  const [platform, setPlatform] = useState<string>("linux");
  const [settingsTab, setSettingsTab] = useState<SettingsTab | null>(null);
  const [boardOpen, setBoardOpen] = useState(false);
  const [boardOrigin, setBoardOrigin] = useState<"controls" | "panel">("controls");
  const [permissionWarning, setPermissionWarning] = useState(false);
  const installHint = useInstallHint();
  const phone = usePhone();
  const shared = useSharedContent();
  const [switcherOpen, setSwitcherOpen] = useState(false);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.altKey && (e.key === "ArrowUp" || e.key === "ArrowDown")) {
        const { channels, activeChannelId } = app;
        const list = channels.filter((c) => c.kind === "text");
        if (list.length === 0) return;
        const current = list.findIndex((c) => c.id === activeChannelId);
        const next = list[(current + (e.key === "ArrowDown" ? 1 : -1) + list.length) % list.length];
        if (next) {
          e.preventDefault();
          void openChannel(next.id);
        }
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [app.channels, app.activeChannelId]);
  const inCall = (action: () => unknown) => () => {
    if (voiceState.channelId) void action();
    else if (app.phase === "ready") showNotice({ tone: "info", text: "Entre na sala para usar esse atalho." });
  };
  const toggleCall = () => {
    const home = homeRoom();
    if (voiceState.channelId) void voice.leave();
    else if (home) void enterRoom(home.id);
  };
  useCommands({
    mic: inCall(() => voice.toggleMic()),
    camera: inCall(() => voice.toggleCamera()),
    hand: inCall(() => voice.toggleHand()),
    call: () => app.phase === "ready" && toggleCall(),
    search: () => app.phase === "ready" && setSwitcherOpen((open) => !open),
    help: () => app.phase === "ready" && setSettingsTab((open) => open ?? "shortcuts"),
  });
  useEffect(() => {
    let cancelled = false;
    (async () => {
      const config = await window.parrot.getConfig();
      const stored = storage.load();
      if (cancelled) return;
      setPlatform(config.platform);
      setState({ serverUrl: stored.serverUrl ?? config.defaultServerUrl });
      preloadSounds();
      if (stored.token) await login(stored.token);
      else setState({ phase: "login" });
    })();
    const offDeepLink = window.parrot.onDeepLink((url) => {
      const token = parseDeepLinkToken(url);
      if (token) login(token);
    });
    const offShareBar = window.parrot.onShareBarAction((action) => {
      if (action === "stop") voice.stopScreen();
      else if (action === "switch") voice.switchScreenSource();
    });
    const offShortcut = window.parrot.onShortcut((action) => {
      if (action === "toggleMic") voice.toggleMic();
      else if (action === "toggleDeafen") voice.toggleDeafen();
      else if (action === "toggleCamera") voice.toggleCamera();
      else if (action === "toggleHand") voice.toggleHand();
      else if (action === "leaveVoice") voice.leave();
      else if (action === "toggleSoundboard") setBoardOpen((v) => !v);
    });
    const onBoard = () => { setBoardOrigin("panel"); setBoardOpen((v) => !v); };
    window.addEventListener("parrot:soundboard", onBoard);
    const offUpdate = startUpdateWatch();
    const offDictation = startDictationWatch();
    const offHandAutoLower = startHandAutoLower();
    const offBubbles = startBubbleWatch();
    void applyShortcuts();
    return () => {
      cancelled = true;
      window.removeEventListener("parrot:soundboard", onBoard);
      offUpdate();
      offDeepLink();
      offShareBar();
      offShortcut();
      offDictation();
      offHandAutoLower();
      offBubbles();
    };
  }, []);

  const screenAllowed = async () => platform !== "darwin" || (await window.parrot.screenPermission()) === "granted";

  const requestShare = async () => {
    if (!(await screenAllowed())) {
      setPermissionWarning(true);
      return;
    }
    voice.startScreen();
  };

  useEffect(() => {
    if (!permissionWarning) return;
    const recheck = async () => {
      if (!(await screenAllowed())) return;
      setPermissionWarning(false);
      voice.startScreen();
    };
    window.addEventListener("focus", recheck);
    return () => window.removeEventListener("focus", recheck);
  }, [permissionWarning]);

  const { screenEnabled, screenSource, screenAudioLive, screenQuality } = voiceState;
  useEffect(() => {
    void window.parrot.setShareBar(
      screenEnabled && screenSource ? { sourceName: screenSource.name, sourceKind: screenSource.kind, audio: screenAudioLive, qualityLabel: screenQuality.label } : null,
    );
  }, [screenEnabled, screenSource, screenAudioLive, screenQuality.label]);

  useEffect(() => {
    if (app.phase === "ready" && app.activeChannelId && !app.messages[app.activeChannelId] && app.channels.some((c) => c.id === app.activeChannelId)) {
      openChannel(app.activeChannelId);
    }
  }, [app.phase, app.activeChannelId, app.channels, app.messages]);

  useEffect(watchChannelLinks, []);
  useEffect(openLinkedChannel, [app.phase]);
  useEffect(() => (app.phase === "ready" ? watchShares() : undefined), [app.phase]);

  useEffect(() => {
    if (app.phase !== "ready" || installHint === "none") return;
    if (!phone) return;
    if (localStorage.getItem(INSTALL_NUDGE_KEY)) return;
    localStorage.setItem(INSTALL_NUDGE_KEY, "1");
    showNotice({
      tone: "info",
      text: "Dá pra instalar a Revoada na tela de início.",
      action: installHint === "prompt" ? { label: "Instalar", run: () => void promptInstall() } : { label: "Como faz", run: () => setSettingsTab("about") },
    });
  }, [app.phase, installHint, phone]);

  useEffect(() => {
    if (app.phase === "ready" && !app.wsConnected) connectSocket();
  }, [app.phase, app.wsConnected]);

  useEffect(() => {
    if (!app.voiceMove) return;
    feelKick(app.voiceMove);
    void followVoiceMove(app.voiceMove);
  }, [app.voiceMove]);

  useEffect(() => {
    if (app.poke) feelPoke(app.poke);
  }, [app.poke]);

  useEffect(() => {
    feelRaisedHands(app.voice);
  }, [app.voice]);

  useEffect(() => {
    if (app.wellness) void feelWellnessReminder(app.wellness);
  }, [app.wellness]);

  useEffect(() => {
    if (!app.scheduledSound) return;
    void playScheduledSound(app.scheduledSound.soundId).then((sound) => {
      if (sound) showNotice({ tone: "info", text: `${sound.emoji} ${sound.name}` });
    });
  }, [app.scheduledSound]);

  useEffect(() => {
    if (app.wellnessChange) feelWellnessChange(app.wellnessChange);
  }, [app.wellnessChange]);

  const roomAhead = phone && !app.loginError && Boolean(app.token ?? storage.load().token);
  if ((app.phase === "boot" || app.phase === "connecting") && !roomAhead) return <Opening platform={platform} />;
  if (app.phase === "login") return <Entry platform={platform} />;

  const overlays = (
    <>
      {voiceState.screenPickerOpen && <ScreenPicker />}
      <AnimatePresence>
      {settingsTab && <Settings key="settings" platform={platform} initialTab={settingsTab} onClose={() => setSettingsTab(null)} />}
      {permissionWarning && (
        <Backdrop key="permission" onClick={() => setPermissionWarning(false)}>
          <ModalBox className="modal modal-narrow" onClick={(e) => e.stopPropagation()} role="dialog" aria-label="Permissão de gravação de tela" data-testid="screen-permission">
            <header><h2>Falta liberar a gravação de tela</h2></header>
            <div className="form permission-steps">
              <p>O Mac só mostra as suas telas e janelas para a Revoada depois dessa permissão. É uma vez só.</p>
              <ol>
                <li>Clique em <strong>Abrir Ajustes do Sistema</strong>.</li>
                <li>Em <strong>Gravação de Tela e Áudio do Sistema</strong>, ligue a <strong>Revoada</strong>.</li>
                <li>Volte aqui e clique em <strong>Reabrir a Revoada</strong>. O Mac só aplica a permissão depois disso.</li>
              </ol>
            </div>
            <footer className="permission-actions">
              <button className="btn" onClick={() => setPermissionWarning(false)}>Agora não</button>
              <button className="btn" onClick={() => window.parrot.relaunch()} data-testid="permission-relaunch">Reabrir a Revoada</button>
              <button className="btn primary" onClick={() => window.parrot.openScreenPermissionSettings()} data-testid="permission-open-settings">Abrir Ajustes do Sistema</button>
            </footer>
          </ModalBox>
        </Backdrop>
      )}
      {switcherOpen && <QuickSwitcher key="switcher" onClose={() => setSwitcherOpen(false)} />}
      {shared.content && !shared.channelId && <SharePicker key="share" />}
      </AnimatePresence>
      <ProfileCardHost onEditProfile={() => setSettingsTab("profile")} />
      <NoticeBar />
      <Invites />
    </>
  );

  return (
    <div className={`shell room-shell platform-${platform}`}>
      <UpdateBanner />
      <RoomShell
        platform={platform}
        board={{ open: boardOpen, origin: boardOrigin, set: (next) => { setBoardOrigin("controls"); setBoardOpen(next); } }}
        settingsOpen={settingsTab !== null}
        onCloseSettings={() => setSettingsTab(null)}
        onOpenSettings={(tab = "account") => setSettingsTab(tab)}
        onOpenSwitcher={() => setSwitcherOpen(true)}
        onRequestShare={requestShare}
      />
      {overlays}
    </div>
  );
};
