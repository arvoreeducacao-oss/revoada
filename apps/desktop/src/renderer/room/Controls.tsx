import { useEffect, useState, type ReactNode } from "react";
import { ChatCircle, DotsNine, DotsThree, Headphones, Microphone, MicrophoneSlash, MonitorArrowUp, PhoneDisconnect, VideoCamera } from "@phosphor-icons/react";
import { listNames } from "@parrot/shared";
import { Avatar } from "../components/Avatar";
import { AnimatePresence } from "../components/Motion";
import { appDrawsBar, phoneBar, useAppBar } from "../lib/app-bar";
import { deviceLabel, useDevices } from "../lib/devices";
import { enterRoom } from "../lib/bubbles";
import { hasExtension } from "../lib/extensions";
import { keyProps, type Command } from "../lib/keys";
import { roomOccupancy } from "../lib/rooms";
import { useAppState } from "../lib/store";
import { canShareScreen, useVoiceState, voice } from "../lib/voice";
import type { Music, Scene } from "./model";
import { MoreMenu, type MoreMenuProps } from "./MoreMenu";
import { MusicNow } from "./Music";

const ICON = { size: 24, weight: "bold" } as const;

const Round = ({ icon, label, title = label, tone = "", pressed, expanded, disabled, command, onClick, testId }: { icon: ReactNode; label: string; title?: string; command?: Command; tone?: string; pressed?: boolean; expanded?: boolean; disabled?: boolean; onClick: () => void; testId: string }) => (
  <button type="button" className={`rv-round ${tone}`} title={title} aria-label={label} aria-pressed={pressed} aria-expanded={expanded} aria-haspopup={expanded === undefined ? undefined : "dialog"} disabled={disabled} onClick={onClick} data-testid={testId} {...keyProps(command)}>
    {icon}
  </button>
);

const SILENT_AFTER_MS = 1_200;

export const useMicFailed = () => {
  const { micEnabled, status, tiles } = useVoiceState();
  const { me } = useAppState();
  const silent = micEnabled && status === "connected" && tiles.find((tile) => tile.identity === me?.id)?.micEnabled === false;
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    if (!silent) {
      setFailed(false);
      return;
    }
    const timer = setTimeout(() => setFailed(true), SILENT_AFTER_MS);
    return () => clearTimeout(timer);
  }, [silent]);
  return failed;
};

const useMicLabel = () => {
  const state = useVoiceState();
  const lists = { audioinput: useDevices("audioinput"), audiooutput: useDevices("audiooutput"), videoinput: useDevices("videoinput") };
  return `Microfone: ${deviceLabel("audioinput", state.micDeviceId ?? state.audio.micId, lists)}\nSaída: ${deviceLabel("audiooutput", state.audio.speakerId, lists)}`;
};

const useMic = () => {
  const { micEnabled } = useVoiceState();
  const failed = useMicFailed();
  const devices = useMicLabel();
  const on = micEnabled && !failed;
  const action = on ? "Desligar o microfone" : "Ligar o microfone";
  return { Glyph: on ? Microphone : MicrophoneSlash, tone: on ? "on" : "off", action, title: `${action}\n${devices}`, toggle: () => void (failed ? voice.setMicEnabled(true) : voice.toggleMic()) };
};

const MicButton = () => {
  const { Glyph, tone, action, title, toggle } = useMic();
  return <Round icon={<Glyph {...ICON} />} label={action} title={title} tone={tone} command="mic" onClick={toggle} testId="toggle-mic" />;
};

const WideMicButton = () => {
  const { Glyph, tone, action, title, toggle } = useMic();
  return (
    <button type="button" className={`rv-btn large rv-wide-mic ${tone}`} title={title} onClick={toggle} data-testid="toggle-mic" {...keyProps("mic")}>
      <Glyph size={20} weight="bold" />
      {action}
    </button>
  );
};

export const LeaveButton = () => <Round icon={<PhoneDisconnect {...ICON} />} label="Sair da sala" tone="leave" command="call" onClick={() => void voice.leave()} testId="leave-voice" />;

export const EnterButton = ({ scene }: { scene: Scene }) => {
  const { voice: participants, me } = useAppState();
  const { status } = useVoiceState();
  const { home } = scene;
  const [asked, setAsked] = useState(false);
  const arrived = asked && scene.ready;
  useEffect(() => {
    if (!arrived) return;
    setAsked(false);
    if (home) void enterRoom(home.id);
  }, [arrived]);
  if (!home && scene.ready) return null;
  const { full, label } = home ? roomOccupancy(home, participants, me?.id) : { full: false, label: "" };
  return (
    <button type="button" className="rv-btn primary large" disabled={asked || full || status === "connecting"} aria-busy={asked} title={full ? `Sala cheia: ${label}` : "Entrar na sala"} onClick={() => (home ? void enterRoom(home.id) : setAsked(true))} data-testid="join-voice" {...keyProps("call")}>
      <Headphones size={20} weight="bold" />
      {full ? "Sala cheia" : "Entrar na sala"}
    </button>
  );
};

export interface MoreControl extends Omit<MoreMenuProps, "phone" | "onClose"> {
  open: boolean;
  onToggle: () => void;
  onClose: () => void;
}

const MoreButton = ({ more }: { more: MoreControl }) => {
  const { handRaised, deafened } = useVoiceState();
  const { open, onToggle, ...menu } = more;
  const alert = handRaised || deafened || (menu.gameLive && !menu.gameShown);
  return (
    <span className="rv-anchor">
      <Round icon={<DotsThree {...ICON} />} label="Mais" tone={open ? "open" : alert ? "alert" : ""} expanded={open} onClick={onToggle} testId="more" />
      <AnimatePresence>{open && <MoreMenu key="more" phone={false} {...menu} />}</AnimatePresence>
    </span>
  );
};

export const CallBar = ({ scene, music, musicOpen, onMusic, more }: { scene: Scene; music: Music | null; musicOpen: boolean; onMusic: () => void; more: MoreControl }) => {
  const state = useVoiceState();
  const hasMusic = hasExtension(useAppState().extensions, "music");
  const screenAction = state.screenEnabled ? "Parar de mostrar a tela" : "Mostrar a tela";
  return (
    <footer className="rv-bar rv-glass" aria-label="Controles da sala">
      {hasMusic && <MusicNow music={music} open={musicOpen} inBubble={scene.inBubble} onOpen={onMusic} />}
      {hasMusic && <span className="rv-bar-rule" aria-hidden="true" />}
      {scene.here ? (
        <div className="rv-call">
          <MicButton />
          <Round icon={<VideoCamera {...ICON} />} label={state.cameraEnabled ? "Desligar a câmera" : "Ligar a câmera"} tone={state.cameraEnabled ? "on" : ""} pressed={state.cameraEnabled} command="camera" onClick={() => void voice.toggleCamera()} testId="toggle-camera" />
          {canShareScreen && <Round icon={<MonitorArrowUp {...ICON} />} label={screenAction} tone={state.screenEnabled ? "on" : ""} pressed={state.screenEnabled} onClick={() => (state.screenEnabled ? void voice.stopScreen() : more.onRequestShare())} testId="toggle-screen" />}
          <MoreButton more={more} />
          <LeaveButton />
        </div>
      ) : (
        <EnterButton scene={scene} />
      )}
    </footer>
  );
};

const FACES = 3;

export const PhoneCall = ({ scene, title, hint, live, clock, onOpen }: { scene: Scene; title: string; hint: string; live: boolean; clock: string; onOpen: () => void }) => {
  const others = scene.seats.filter((seat) => !seat.isMe);
  const faces = others.length > 0 ? others : scene.seats;
  const names = others.length > 0 ? listNames(others.map((seat) => seat.name)) : "Só você";
  return (
    <section className="rv-call-now" aria-label={`Você está na ${title.toLowerCase()}`} data-testid="phone-call">
      <button type="button" className="rv-call-open" aria-label={`Voltar para a ${title.toLowerCase()}. ${live ? hint : names}`} onClick={onOpen} data-testid="phone-call-open">
        <span className="rv-call-faces" aria-hidden="true">
          {faces.slice(0, FACES).map((seat) => <span key={seat.userId} className={seat.speaking ? "speaking" : undefined}><Avatar user={seat.user} size={32} /></span>)}
        </span>
        <span className="rv-call-text">
          <strong>{live ? title : `${title} · ${clock}`}</strong>
          <small role={live ? "status" : undefined}>{live ? hint : names}</small>
        </span>
      </button>
      <MicButton />
      <LeaveButton />
    </section>
  );
};

type PhoneTab = "room" | "talks";

interface PhoneTabsProps {
  scene: Scene;
  more: MoreControl;
  tab: PhoneTab;
  unread: number;
  onTab: (tab: PhoneTab) => void;
}

const PageTabs = ({ scene, more, tab, unread, onTab }: PhoneTabsProps) => (
  <div className="rv-dock-row">
    <nav className="rv-tabs rv-glass" aria-label="Revoada">
      <button type="button" aria-current={tab === "room" ? "page" : undefined} onClick={() => onTab("room")} data-testid="tab-room"><Headphones {...ICON} />Sala</button>
      <button type="button" aria-current={tab === "talks" ? "page" : undefined} onClick={() => onTab("talks")} data-testid="tab-talks">
        <span className="rv-tab-icon"><ChatCircle {...ICON} />{unread > 0 && <span className="rv-badge">{unread > 99 ? "99+" : unread}</span>}</span>
        Conversas
      </button>
      {scene.here && <button type="button" aria-haspopup="dialog" aria-expanded={more.open} onClick={more.onToggle} data-testid="tab-more"><DotsNine {...ICON} />Mais</button>}
    </nav>
    {!scene.here ? <EnterButton scene={scene} /> : tab === "room" && <MicButton />}
  </div>
);

const AppTabs = ({ scene, more, tab, unread, covered, onTab, onSearch }: PhoneTabsProps & { covered: boolean; onSearch: () => void }) => {
  const { here } = scene;
  useAppBar(covered ? null : phoneBar({ tab, here, unread }), (id) => {
    if (id === "talks" && tab === "talks") document.querySelector(".rv-rail-list")?.scrollTo({ top: 0, behavior: "smooth" });
    else if (id === "room" || id === "talks") onTab(id);
    else if (id === "more") more.onToggle();
    else if (id === "search") onSearch();
  });
  if (!here) return <EnterButton scene={scene} />;
  return tab === "room" ? <WideMicButton /> : null;
};

export const PhoneDock = ({ music, covered, onMusic, onSearch, ...tabs }: PhoneTabsProps & { music: Music | null; covered: boolean; onMusic: () => void; onSearch: () => void }) => {
  const hasMusic = hasExtension(useAppState().extensions, "music");
  const { open, onToggle, ...menu } = tabs.more;
  return (
    <footer className="rv-dock">
      {hasMusic && tabs.tab === "room" && <div className="rv-dock-music rv-glass"><MusicNow music={music} open={false} inBubble={tabs.scene.inBubble} onOpen={onMusic} /></div>}
      {appDrawsBar() ? <AppTabs {...tabs} covered={covered} onSearch={onSearch} /> : <PageTabs {...tabs} />}
      <AnimatePresence>{open && <span className="rv-anchor"><MoreMenu key="more" phone {...menu} /></span>}</AnimatePresence>
    </footer>
  );
};
