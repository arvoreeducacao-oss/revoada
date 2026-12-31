import { useEffect, useState, type ReactNode } from "react";
import { ChatCircle, DotsNine, DotsThree, Headphones, MagnifyingGlass, Microphone, MicrophoneSlash, MonitorArrowUp, PhoneDisconnect, VideoCamera, type Icon } from "@phosphor-icons/react";
import { listNames } from "@parrot/shared";
import { Avatar } from "../components/Avatar";
import { AnimatePresence } from "../components/Motion";
import { appDrawsBar, phoneBar, useAppBar, type AppBar } from "../lib/app-bar";
import { deviceLabel, useDevices } from "../lib/devices";
import { enterRoom } from "../lib/bubbles";
import { hasExtension } from "../lib/extensions";
import { keyProps, type Command } from "../lib/keys";
import { roomOccupancy } from "../lib/rooms";
import { useAppState } from "../lib/store";
import { canShareScreen, useVoiceState, voice } from "../lib/voice";
import type { Music, Scene } from "./model";
import { GlassBar, GlassRound } from "./glass-bar/GlassBar";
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

const PLACES: Record<string, Icon> = { room: Headphones, talks: ChatCircle, more: DotsNine };

const BorrowedBar = ({ bar, onChoose }: { bar: AppBar | null; onChoose: (id: string) => void }) => {
  useAppBar(bar, onChoose);
  return null;
};

const PageBar = ({ bar, moreOpen, onChoose }: { bar: AppBar; moreOpen: boolean; onChoose: (id: string) => void }) => {
  const places = bar.items.map(({ id, label, badge }) => ({ id, label, badge, glyph: PLACES[id] ?? DotsNine, opened: id === "more" ? moreOpen : undefined }));
  return (
    <div className="rv-dock-row">
      <GlassBar label="Revoada" places={places} active={bar.active} onPick={onChoose} />
      <GlassRound label={bar.action.label} icon={<MagnifyingGlass {...ICON} />} onClick={() => onChoose(bar.action.id)} testId="bar-search" />
    </div>
  );
};

interface PhoneDockProps {
  scene: Scene;
  music: Music | null;
  more: MoreControl;
  tab: PhoneTab;
  unread: number;
  covered: boolean;
  onTab: (tab: PhoneTab) => void;
  onMusic: () => void;
  onSearch: () => void;
}

export const PhoneDock = ({ scene, music, more, tab, unread, covered, onTab, onMusic, onSearch }: PhoneDockProps) => {
  const hasMusic = hasExtension(useAppState().extensions, "music");
  const { here } = scene;
  const { open, onToggle, ...menu } = more;
  const bar = phoneBar({ tab, here, unread });
  const choose = (id: string) => {
    if (id === "talks" && tab === "talks") document.querySelector(".rv-rail-list")?.scrollTo({ top: 0, behavior: "smooth" });
    else if (id === "room" || id === "talks") onTab(id);
    else if (id === "more") onToggle();
    else if (id === "search") onSearch();
  };
  return (
    <footer className="rv-dock">
      {hasMusic && tab === "room" && <div className="rv-dock-music rv-glass"><MusicNow music={music} open={false} inBubble={scene.inBubble} onOpen={onMusic} /></div>}
      {!here ? <EnterButton scene={scene} /> : tab === "room" && <WideMicButton />}
      {appDrawsBar() ? <BorrowedBar bar={covered ? null : bar} onChoose={choose} /> : <PageBar bar={bar} moreOpen={open} onChoose={choose} />}
      <AnimatePresence>{open && <span className="rv-anchor"><MoreMenu key="more" phone {...menu} /></span>}</AnimatePresence>
    </footer>
  );
};
