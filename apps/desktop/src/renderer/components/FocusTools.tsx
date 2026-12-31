import { useEffect, useState, type ReactNode, type RefObject } from "react";
import { showNotice } from "../lib/rooms";
import { Icon } from "./Icon";

export const FocusTools = ({ expanded, onToggleExpanded, fullscreenTarget, withFullscreen, children }: { expanded: boolean; onToggleExpanded: () => void; fullscreenTarget: RefObject<HTMLDivElement | null>; withFullscreen: boolean; children?: ReactNode }) => {
  const [fullscreen, setFullscreen] = useState(false);
  useEffect(() => {
    const sync = () => setFullscreen(document.fullscreenElement !== null && document.fullscreenElement === fullscreenTarget.current);
    document.addEventListener("fullscreenchange", sync);
    return () => document.removeEventListener("fullscreenchange", sync);
  }, [fullscreenTarget]);
  const toggleFullscreen = () => {
    if (document.fullscreenElement) {
      void document.exitFullscreen();
      return;
    }
    fullscreenTarget.current?.requestFullscreen().catch(() => showNotice({ tone: "error", text: "Não deu pra abrir em tela cheia." }));
  };
  const expandLabel = expanded ? "Mostrar as pessoas" : "Expandir: esconder as pessoas";
  const fullscreenLabel = fullscreen ? "Sair da tela cheia" : "Tela cheia";
  return (
    <div className="focus-tools" data-testid="focus-tools">
      {children}
      {!fullscreen && (
        <button type="button" className="focus-tool" title={expandLabel} aria-label={expandLabel} aria-pressed={expanded} onClick={onToggleExpanded} data-testid="focus-expand">
          <Icon name={expanded ? "collapse" : "expand"} size={18} />
        </button>
      )}
      {withFullscreen && (
        <button type="button" className="focus-tool" title={fullscreenLabel} aria-label={fullscreenLabel} aria-pressed={fullscreen} onClick={toggleFullscreen} data-testid="focus-fullscreen">
          <Icon name={fullscreen ? "fullscreenExit" : "fullscreen"} size={18} />
        </button>
      )}
    </div>
  );
};
