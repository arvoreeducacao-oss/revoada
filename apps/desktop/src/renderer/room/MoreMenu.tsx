import { useState, type ReactNode } from "react";
import { CaretLeft, CaretRight, Couch, Ear, FlowerLotus, GameController, Hand, HandPalm, Keyboard, Megaphone, MonitorArrowUp, SlidersHorizontal, SpeakerHigh, SpeakerSlash, VideoCamera, Waveform } from "@phosphor-icons/react";
import { isAwayRoom } from "@parrot/shared";
import { BarMenu } from "../components/BarMenu";
import { DeviceSection } from "../components/DeviceMenu";
import { ShareOptions } from "../components/ShareOptions";
import { SpatialPanel } from "../components/SpatialAudio";
import { WellnessPanel } from "../components/WellnessReminder";
import { enterRoom } from "../lib/bubbles";
import { hasExtension } from "../lib/extensions";
import { ariaKeysOf, keysOf, type Command } from "../lib/keys";
import { useAppState } from "../lib/store";
import { canShareScreen, useVoiceState, voice } from "../lib/voice";

type Panel = "list" | "devices" | "spatial" | "wellness" | "share";
const ICON = { size: 20, weight: "bold" } as const;
const PANEL_TITLES: Record<Exclude<Panel, "list">, string> = { devices: "Microfone e saída", spatial: "Som espacial", wellness: "Bem-estar", share: "Qualidade da tela" };

const Item = ({ icon, children, hint, command, opens = false, pressed, onClick, testId }: { icon: ReactNode; children: ReactNode; hint?: string; command?: Command; opens?: boolean; pressed?: boolean; onClick: () => void; testId: string }) => (
  <button type="button" className="rv-item" aria-pressed={pressed} aria-keyshortcuts={command && ariaKeysOf(command)} onClick={onClick} data-testid={testId}>
    {icon}
    <span className="rv-item-text">{children}</span>
    {hint && <span className="rv-item-hint">{hint}</span>}
    {command && <kbd aria-hidden="true">{keysOf(command)}</kbd>}
    {opens && <CaretRight size={16} weight="bold" className="rv-item-caret" />}
  </button>
);

const Toggle = ({ icon, label, checked, onChange, testId }: { icon: ReactNode; label: string; checked: boolean; onChange: (checked: boolean) => void; testId: string }) => (
  <label className="rv-item rv-toggle">
    {icon}
    <span className="rv-item-text">{label}</span>
    <input type="checkbox" role="switch" checked={checked} onChange={(event) => onChange(event.target.checked)} data-testid={testId} />
  </label>
);

export interface MoreMenuProps {
  phone: boolean;
  gameLive: boolean;
  gameShown: boolean;
  gamesWaiting: number;
  onSounds: () => void;
  onGames: () => void;
  onRequestShare: () => void;
  onShortcuts: () => void;
  onClose: () => void;
}

export const MoreMenu = ({ phone, gameLive, gameShown, gamesWaiting, onSounds, onGames, onRequestShare, onShortcuts, onClose }: MoreMenuProps) => {
  const [panel, setPanel] = useState<Panel>("list");
  const state = useVoiceState();
  const { channels, extensions, awayRoom } = useAppState();
  const away = channels.find((channel) => isAwayRoom(channel, awayRoom));
  const run = (action: () => void) => () => {
    onClose();
    action();
  };
  return (
    <BarMenu label="Mais" onClose={onClose} testId="more-menu" className={`rv-more device-menu panel-${panel}`}>
      {panel !== "list" && (
        <header className="rv-more-head">
          <button type="button" className="rv-icon" title="Voltar" aria-label="Voltar" autoFocus onClick={() => setPanel("list")} data-testid="more-back"><CaretLeft {...ICON} /></button>
          <strong>{PANEL_TITLES[panel]}</strong>
        </header>
      )}
      {panel === "list" && (
        <>
          {phone && <Item icon={<VideoCamera {...ICON} />} pressed={state.cameraEnabled} onClick={run(() => void voice.toggleCamera())} testId="more-camera">{state.cameraEnabled ? "Desligar a câmera" : "Ligar a câmera"}</Item>}
          {phone && canShareScreen && <Item icon={<MonitorArrowUp {...ICON} />} pressed={state.screenEnabled} onClick={run(() => (state.screenEnabled ? void voice.stopScreen() : onRequestShare()))} testId="more-screen">{state.screenEnabled ? "Parar de mostrar a tela" : "Mostrar a tela"}</Item>}
          <Item icon={state.handRaised ? <Hand {...ICON} /> : <HandPalm {...ICON} />} pressed={state.handRaised} command={phone ? undefined : "hand"} onClick={run(() => voice.toggleHand())} testId="more-hand">{state.handRaised ? "Abaixar a mão" : "Levantar a mão"}</Item>
          <Item icon={<Megaphone {...ICON} />} onClick={run(onSounds)} testId="more-sounds">Sons</Item>
          {hasExtension(extensions, "store") && <Item icon={<GameController {...ICON} />} hint={gameLive ? "Em andamento" : gamesWaiting > 0 ? `${gamesWaiting} para aprovar` : undefined} onClick={run(onGames)} testId="more-games">{gameLive ? (gameShown ? "Esconder a partida" : "Voltar para a partida") : "Jogos"}</Item>}
          <Item icon={<FlowerLotus {...ICON} />} opens onClick={() => setPanel("wellness")} testId="more-wellness">Bem-estar</Item>
          {away && away.id !== state.channelId && <Item icon={<Couch {...ICON} />} onClick={run(() => void enterRoom(away.id))} testId="more-away">{`Ir para a ${awayRoom.label}`}</Item>}
          <hr />
          <Item icon={state.deafened ? <SpeakerHigh {...ICON} /> : <SpeakerSlash {...ICON} />} pressed={state.deafened} onClick={run(() => voice.toggleDeafen())} testId="more-deafen">{state.deafened ? "Voltar a ouvir" : "Parar de ouvir"}</Item>
          <Item icon={<Ear {...ICON} />} hint={state.spatialEnabled ? "Ligado" : "Desligado"} opens onClick={() => setPanel("spatial")} testId="more-spatial">Som espacial</Item>
          <Item icon={<SlidersHorizontal {...ICON} />} opens onClick={() => setPanel("devices")} testId="more-devices">Microfone e saída</Item>
          {canShareScreen && <Item icon={<MonitorArrowUp {...ICON} />} opens onClick={() => setPanel("share")} testId="more-share">Qualidade da tela</Item>}
          {!phone && <Item icon={<Keyboard {...ICON} />} command="help" onClick={run(onShortcuts)} testId="more-shortcuts">Atalhos</Item>}
        </>
      )}
      {panel === "devices" && (
        <>
          <Toggle icon={<Waveform {...ICON} />} label="Tirar o ruído do microfone" checked={state.audio.noiseSuppression} onChange={(noiseSuppression) => voice.setAudioSettings({ noiseSuppression })} testId="more-noise" />
          <DeviceSection title="Microfone" kind="audioinput" value={state.audio.micId} onPick={(micId) => voice.setAudioSettings({ micId })} />
          <DeviceSection title="Saída de áudio" kind="audiooutput" value={state.audio.speakerId} onPick={(speakerId) => voice.setAudioSettings({ speakerId })} />
          <DeviceSection title="Câmera" kind="videoinput" value={state.audio.cameraId} onPick={(cameraId) => voice.setAudioSettings({ cameraId })} />
        </>
      )}
      {panel === "spatial" && (
        <>
          <Toggle icon={<Ear {...ICON} />} label="Ouvir cada pessoa de um lado" checked={state.spatialEnabled} onChange={(enabled) => voice.setSpatialEnabled(enabled)} testId="more-spatial-toggle" />
          {state.spatialEnabled && <SpatialPanel />}
        </>
      )}
      {panel === "wellness" && <WellnessPanel />}
      {panel === "share" && <ShareOptions onSwitch={onClose} />}
    </BarMenu>
  );
};
