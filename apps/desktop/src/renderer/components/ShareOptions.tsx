import { SCREEN_SHARE_QUALITIES } from "@parrot/shared";
import { useVoiceState, voice } from "../lib/voice";

export const ShareOptions = ({ onSwitch }: { onSwitch: () => void }) => {
  const state = useVoiceState();
  return (
    <>
      {state.screenEnabled && state.screenSource && (
        <div className="share-live">
          <span className="share-live-title">No ar: {state.screenSource.name}</span>
          <span className="muted small">{state.screenAudioLive ? "Com áudio" : "Sem áudio"}</span>
          <button className="btn small-btn" onClick={() => { onSwitch(); voice.switchScreenSource(); }} data-testid="share-switch">Trocar tela ou janela</button>
        </div>
      )}
      <h3>Qualidade</h3>
      {SCREEN_SHARE_QUALITIES.map((q) => (
        <label key={q.id}>
          <input type="radio" name="quality" checked={state.screenQuality.id === q.id} onChange={() => voice.setScreenOptions(q, state.contentHint)} />
          {q.label}
        </label>
      ))}
      <h3>Otimizar para</h3>
      <label>
        <input type="radio" name="hint" checked={state.contentHint === "detail"} onChange={() => voice.setScreenOptions(state.screenQuality, "detail")} />
        Nitidez (código, texto)
      </label>
      <label>
        <input type="radio" name="hint" checked={state.contentHint === "motion"} onChange={() => voice.setScreenOptions(state.screenQuality, "motion")} />
        Fluidez (vídeo, jogo)
      </label>
      <p className="muted small">{state.screenEnabled ? "Vale na hora, sem parar o compartilhamento." : "Vale quando você compartilhar."}</p>
    </>
  );
};
