import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { SCREEN_SHARE_QUALITIES } from "@parrot/shared";
import type { CaptureSource, ScreenCapabilities } from "../../preload/index";
import { useVoiceState, voice, type ScreenSourceInfo } from "../lib/voice";
import { Icon } from "./Icon";

type SourceKind = CaptureSource["kind"];

const REFRESH_MS = 4000;

const startLivePreview = async (sourceId: string, element: HTMLVideoElement) => {
  const constraints = {
    audio: false,
    video: { mandatory: { chromeMediaSource: "desktop", chromeMediaSourceId: sourceId, maxWidth: 960, maxHeight: 540, maxFrameRate: 15 } },
  } as unknown as MediaStreamConstraints;
  const stream = await navigator.mediaDevices.getUserMedia(constraints);
  element.srcObject = stream;
  void element.play().catch(() => undefined);
  return () => {
    stream.getTracks().forEach((track) => track.stop());
    if (element.srcObject === stream) element.srcObject = null;
  };
};

const matches = (source: CaptureSource, query: string) => source.name.toLocaleLowerCase("pt-BR").includes(query.trim().toLocaleLowerCase("pt-BR"));

export const ScreenPicker = () => {
  const { screenQuality, contentHint, screenAudio, screenAudioSupport, screenEnabled } = useVoiceState();
  const [sources, setSources] = useState<CaptureSource[] | null>(null);
  const [blocked, setBlocked] = useState(false);
  const [capabilities, setCapabilities] = useState<ScreenCapabilities | null>(null);
  const [tab, setTab] = useState<SourceKind>("screen");
  const [query, setQuery] = useState("");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [withAudio, setWithAudio] = useState(screenAudio);
  const [previewLive, setPreviewLive] = useState(false);
  const previewRef = useRef<HTMLVideoElement>(null);
  const stopPreviewRef = useRef<(() => void) | null>(null);
  const settledRef = useRef(false);

  const stopPreview = useCallback(() => {
    stopPreviewRef.current?.();
    stopPreviewRef.current = null;
    setPreviewLive(false);
  }, []);

  const finish = useCallback(
    (source: CaptureSource | null) => {
      if (settledRef.current) return;
      settledRef.current = true;
      stopPreview();
      const info: ScreenSourceInfo | null = source ? { id: source.id, name: source.name, kind: source.kind } : null;
      voice.chooseScreenSource(info, withAudio);
    },
    [stopPreview, withAudio],
  );

  useEffect(() => {
    let cancelled = false;
    const load = async () => {
      const list = await window.parrot.listSources();
      if (cancelled) return;
      setBlocked(list.blocked);
      setSources(list.sources);
    };
    void load();
    window.parrot.screenCapabilities().then((c) => !cancelled && setCapabilities(c));
    const timer = setInterval(load, REFRESH_MS);
    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, []);

  const counts = useMemo(() => {
    const list = sources ?? [];
    return {
      screen: list.filter((s) => s.kind === "screen" && matches(s, query)).length,
      window: list.filter((s) => s.kind === "window" && matches(s, query)).length,
    };
  }, [sources, query]);

  useEffect(() => {
    if (!query.trim() || counts[tab] > 0) return;
    const other: SourceKind = tab === "screen" ? "window" : "screen";
    if (counts[other] > 0) setTab(other);
  }, [counts, tab, query]);

  const visible = useMemo(() => (sources ?? []).filter((s) => s.kind === tab && matches(s, query)), [sources, tab, query]);
  const selected = sources?.find((s) => s.id === selectedId) ?? null;

  useEffect(() => {
    if (selectedId && sources && !sources.some((s) => s.id === selectedId)) setSelectedId(null);
  }, [sources, selectedId]);

  useEffect(() => {
    stopPreview();
    const element = previewRef.current;
    if (!selectedId || !element || !capabilities?.livePreview) return;
    let cancelled = false;
    startLivePreview(selectedId, element)
      .then((stop) => {
        if (cancelled) return stop();
        stopPreviewRef.current = stop;
        setPreviewLive(true);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
      stopPreview();
    };
  }, [selectedId, capabilities?.livePreview, stopPreview]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") finish(null);
      if (e.key === "Enter" && selected && !(e.target instanceof HTMLInputElement && e.target.type === "search")) finish(selected);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [finish, selected]);

  const title = screenEnabled ? "Trocar o que você compartilha" : "Compartilhar tela";
  const confirmLabel = screenEnabled ? "Trocar para esta" : "Compartilhar";
  const audioDisabled = !screenAudioSupport.supported;

  return (
    <div className="modal-backdrop" onClick={() => finish(null)}>
      <div className="modal picker" onClick={(e) => e.stopPropagation()} role="dialog" aria-label={title} data-testid="screen-picker">
        <header>
          <h2>{title}</h2>
          <button className="icon-btn" onClick={() => finish(null)} title="Fechar" aria-label="Fechar"><Icon name="close" size={18} /></button>
        </header>
        {blocked ? (
          <div className="picker-blocked" data-testid="picker-blocked">
            <h3>O Mac ainda não deixa a Revoada ver a tela</h3>
            <p>Sem a permissão de Gravação de Tela, o macOS não entrega nem as telas nem as janelas. Libere a Revoada em Ajustes do Sistema, Privacidade e Segurança, Gravação de Tela e Áudio do Sistema. Depois reabra a Revoada.</p>
            <div className="row">
              <button className="btn primary" onClick={() => window.parrot.openScreenPermissionSettings()}>Abrir Ajustes do Sistema</button>
              <button className="btn" onClick={() => window.parrot.relaunch()}>Já liberei, reabrir a Revoada</button>
            </div>
          </div>
        ) : (
          <div className="picker-body">
            <div className="picker-list">
              <div className="picker-toolbar">
                <div className="tabs">
                  <button className={tab === "screen" ? "active" : ""} onClick={() => setTab("screen")} data-testid="picker-tab-screen">Telas <span className="picker-count">{counts.screen}</span></button>
                  <button className={tab === "window" ? "active" : ""} onClick={() => setTab("window")} data-testid="picker-tab-window">Janelas <span className="picker-count">{counts.window}</span></button>
                </div>
                <label className="picker-search">
                  <Icon name="search" size={16} animate={false} />
                  <input type="search" placeholder="Buscar janela ou app" value={query} onChange={(e) => setQuery(e.target.value)} aria-label="Buscar janela ou app" data-testid="picker-search" autoFocus />
                </label>
              </div>
              <div className="sources">
                {sources === null && <p className="muted">Procurando telas…</p>}
                {sources !== null && visible.length === 0 && <p className="muted">{query.trim() ? `Nada com "${query.trim()}".` : "Nada aqui."}</p>}
                {visible.map((source) => (
                  <button
                    key={source.id}
                    className={`source ${source.id === selectedId ? "selected" : ""}`}
                    onClick={() => setSelectedId(source.id)}
                    onDoubleClick={() => finish(source)}
                    aria-pressed={source.id === selectedId}
                    data-testid={`source-${source.kind}`}
                  >
                    <img src={source.thumbnail} alt="" />
                    <span>
                      {source.appIcon && <img className="app-icon" src={source.appIcon} alt="" />}
                      <span className="source-name">{source.name}</span>
                    </span>
                  </button>
                ))}
              </div>
            </div>
            <aside className="picker-side">
              <div className={`picker-preview ${selected ? "" : "empty"}`}>
                <video ref={previewRef} muted playsInline autoPlay className={previewLive ? "" : "picker-preview-idle"} data-testid="picker-preview" />
                {selected && !previewLive && <img src={selected.thumbnail} alt="" />}
                {!selected && <p className="muted small">Escolha uma tela ou janela para ver a prévia.</p>}
                {previewLive && <span className="badge live">AO VIVO</span>}
              </div>
              {selected && <p className="picker-selected" title={selected.name}>{selected.name}</p>}
              <label className="picker-field">
                <span>Qualidade</span>
                <select value={screenQuality.id} onChange={(e) => voice.setScreenOptions(SCREEN_SHARE_QUALITIES.find((q) => q.id === e.target.value) ?? screenQuality, contentHint)} data-testid="picker-quality">
                  {SCREEN_SHARE_QUALITIES.map((q) => <option key={q.id} value={q.id}>{q.label}</option>)}
                </select>
              </label>
              <div className="picker-field">
                <span>Otimizar para</span>
                <div className="segmented" role="radiogroup" aria-label="Otimizar para">
                  <button role="radio" aria-checked={contentHint === "detail"} className={contentHint === "detail" ? "active" : ""} onClick={() => voice.setScreenOptions(screenQuality, "detail")}>Nitidez</button>
                  <button role="radio" aria-checked={contentHint === "motion"} className={contentHint === "motion" ? "active" : ""} onClick={() => voice.setScreenOptions(screenQuality, "motion")}>Fluidez</button>
                </div>
              </div>
              <label className={`switch-row ${audioDisabled ? "disabled" : ""}`}>
                <input type="checkbox" checked={withAudio && !audioDisabled} disabled={audioDisabled} onChange={(e) => setWithAudio(e.target.checked)} data-testid="picker-audio" />
                <span>
                  <strong>Compartilhar o áudio</strong>
                  <small data-testid="picker-audio-hint">
                    {audioDisabled
                      ? screenAudioSupport.reason ?? "Este computador não entrega o áudio da tela."
                      : screenAudioSupport.note ?? "Vai o som do computador. As vozes da sala ficam de fora."}
                  </small>
                </span>
              </label>
            </aside>
          </div>
        )}
        <footer>
          <button className="btn" onClick={() => finish(null)}>Cancelar</button>
          {!blocked && <button className="btn primary" disabled={!selected} onClick={() => finish(selected)} data-testid="picker-confirm">{confirmLabel}</button>}
        </footer>
      </div>
    </div>
  );
};
