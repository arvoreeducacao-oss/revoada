import { useVoiceState, voice } from "../lib/voice";
import { Icon } from "./Icon";

const useLiveAudio = (identity: string) => {
  const voiceState = useVoiceState();
  return { muted: voiceState.screenMuted[identity] ?? false, volume: voiceState.screenVolumes[identity] ?? 100 };
};

export const LiveAudioTool = ({ identity }: { identity: string }) => {
  const { muted, volume } = useLiveAudio(identity);
  const muteLabel = muted ? "Ouvir o som da live" : "Silenciar o som da live";
  return (
    <div className={`live-audio-tool ${muted ? "muted" : ""}`} data-testid="live-audio-tool">
      <button type="button" className="focus-tool" title={muteLabel} aria-label={muteLabel} aria-pressed={muted} onClick={() => voice.setScreenMuted(identity, !muted)} data-testid="live-mute">
        <Icon name={muted ? "speakerOff" : "speaker"} size={18} />
      </button>
      <div className="live-audio-slider">
        <input type="range" min={0} max={200} value={volume} disabled={muted} aria-label="Volume da live" aria-valuetext={`${volume}%`} onChange={(e) => voice.setScreenVolume(identity, Number(e.target.value))} data-testid="live-volume" />
        <span className="live-audio-percent">{muted ? "mudo" : `${volume}%`}</span>
      </div>
    </div>
  );
};
