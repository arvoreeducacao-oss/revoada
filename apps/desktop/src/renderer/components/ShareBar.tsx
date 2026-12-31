import { useEffect, useState } from "react";
import type { ShareBarState } from "../../preload/index";
import { Icon } from "./Icon";

export const ShareBar = () => {
  const [state, setState] = useState<ShareBarState | null>(null);

  useEffect(() => window.parrot.onShareBarState(setState), []);

  if (!state) return null;

  return (
    <div className="share-bar" role="status" aria-live="polite" data-testid="share-bar">
      <span className="share-bar-dot" aria-hidden="true" />
      <button className="share-bar-info" onClick={() => window.parrot.shareBarAction("focus")} title="Voltar para a Revoada">
        <strong>Você está compartilhando</strong>
        <span>
          {state.sourceKind === "screen" ? "Tela" : "Janela"}: {state.sourceName} · {state.qualityLabel}
          {state.audio ? " · com áudio" : ""}
        </span>
      </button>
      <button className="share-bar-btn" onClick={() => window.parrot.shareBarAction("switch")} data-testid="share-bar-switch">
        <Icon name="screen" size={16} />
        Trocar
      </button>
      <button className="share-bar-btn stop" onClick={() => window.parrot.shareBarAction("stop")} data-testid="share-bar-stop">
        Parar
      </button>
    </div>
  );
};
