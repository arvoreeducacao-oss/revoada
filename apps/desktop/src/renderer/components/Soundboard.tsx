import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import type { Sound } from "@parrot/shared";
import { setState, useAppState } from "../lib/store";
import { api, loadSounds } from "../lib/api";
import { decodeFile, downloadSound, isSoundPlaying, playBuffer, playSoundEverywhere, preloadAll, preloadSound, previewSound, setGlobalVolume, setSoundboardMuted, stopSound, toggleFavorite, useSoundboard, forgetSound } from "../lib/soundboard";
import { Picker } from "./EmojiPicker";
import { emojify } from "../lib/twemoji";
import { Icon, type IconName } from "./Icon";
import { formatTime } from "./Card";
import { useDismiss } from "../lib/dismiss";
import { leftInside, topInside } from "../lib/screen-edges";
import { showNotice } from "../lib/rooms";

const SoundDialog = ({ sound, onClose }: { sound: Sound | null; onClose: () => void }) => {
  const [file, setFile] = useState<File | null>(null);
  const [buffer, setBuffer] = useState<AudioBuffer | null>(null);
  const [name, setName] = useState(sound?.name ?? "");
  const [emoji, setEmoji] = useState(sound?.emoji ?? "🔊");
  const [volume, setVolume] = useState(sound?.volume ?? 100);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const pickFile = async (picked: File | null) => {
    setFile(picked);
    setBuffer(null);
    setError(null);
    if (!picked) return;
    try {
      const decoded = await decodeFile(picked);
      setBuffer(decoded);
      setName((current) => current || picked.name.replace(/\.[^.]+$/, "").slice(0, 40));
    } catch {
      setError("Não consegui ler esse arquivo como áudio.");
    }
  };

  const preview = () => {
    if (buffer) playBuffer(`preview:${name}`, buffer, volume, { transmit: false, monitor: true });
  };

  const save = async () => {
    setSaving(true);
    setError(null);
    try {
      if (sound) {
        await api.updateSound(sound.id, { name, emoji, volume });
      } else {
        if (!file || !buffer) throw new Error("Escolha um arquivo de áudio.");
        await api.uploadSound({ file, name, emoji, volume, durationMs: Math.round(buffer.duration * 1000) });
      }
      onClose();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setSaving(false);
    }
  };

  return createPortal(
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal modal-narrow" onClick={(e) => e.stopPropagation()} role="dialog" aria-label={sound ? "Editar som" : "Adicionar som"}>
        <header>
          <h2>{sound ? "Editar som" : "Adicionar som"}</h2>
        </header>
        <div className="form">
          {!sound && (
            <label className="field">
              <span>Arquivo (mp3, ogg, wav, m4a · até 8 MB, sem limite de duração)</span>
              <span className="file-pick">
                <span className="btn">Escolher arquivo</span>
                <span className="file-pick-name">{file ? `${file.name}${buffer ? ` · ${formatTime(buffer.duration * 1000)}` : ""}` : "Nenhum arquivo escolhido"}</span>
                <input type="file" accept="audio/*" onChange={(e) => pickFile(e.target.files?.[0] ?? null)} />
              </span>
            </label>
          )}
          <label className="field">
            <span>Nome</span>
            <input value={name} maxLength={40} onChange={(e) => setName(e.target.value)} placeholder="galo da manhã" data-testid="sound-name" />
          </label>
          <label className="field">
            <span>Emoji</span>
            <div className="emoji-row">
              <span className="emoji-field">
                <input className="emoji-input" value={emoji} onChange={(e) => setEmoji(e.target.value)} aria-label="Emoji do som" data-testid="sound-emoji" />
                <span className="emoji-preview" aria-hidden="true">{emojify(emoji)}</span>
              </span>
              <Picker onPick={setEmoji} autoFocus={false} width="100%" height={300} />
            </div>
          </label>
          <label className="field">
            <span>Volume · {volume}%</span>
            <div className="row">
              <input type="range" min={0} max={200} value={volume} onChange={(e) => setVolume(Number(e.target.value))} data-testid="sound-volume" />
              <button type="button" className="btn" onClick={preview} disabled={!buffer} title="Ouvir só aqui">Ouvir</button>
            </div>
          </label>
        </div>
        <footer>
          {error && <p className="error modal-error" role="alert">{error}</p>}
          <button className="btn" onClick={onClose}>Cancelar</button>
          <button className="btn primary" onClick={save} disabled={saving || !name.trim() || (!sound && !buffer)} data-testid="sound-save">{saving ? "Salvando…" : "Salvar"}</button>
        </footer>
      </div>
    </div>,
    document.body,
  );
};

const EntranceDialog = ({ sound, onClose }: { sound: Sound; onClose: () => void }) => {
  const [volume, setVolume] = useState(sound.volume);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const preview = async () => {
    playBuffer(`preview:${sound.id}`, await preloadSound(sound.id), volume, { transmit: false, monitor: true });
  };
  const save = async () => {
    setSaving(true);
    setError(null);
    try {
      const { sound: saved } = await api.setEntranceSound(sound.id, volume);
      setState({ entranceSound: saved });
      onClose();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setSaving(false);
    }
  };
  return createPortal(
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal modal-narrow" onClick={(e) => e.stopPropagation()} role="dialog" aria-label="Som de entrada">
        <header>
          <h2>Som de entrada</h2>
        </header>
        <div className="form">
          <p className="muted small">Toca pra todo mundo na sala quando você entra. Na prévia, só você ouve.</p>
          <p className="entrance-pick"><span className="sound-emoji">{emojify(sound.emoji)}</span><strong>{sound.name}</strong></p>
          <label className="field">
            <span>Volume · {volume}%</span>
            <div className="row">
              <input type="range" min={0} max={200} value={volume} onChange={(e) => setVolume(Number(e.target.value))} data-testid="entrance-volume" />
              <button type="button" className="btn" onClick={() => void preview()} title="Ouvir só aqui">Ouvir</button>
            </div>
          </label>
        </div>
        <footer>
          {error && <p className="error modal-error" role="alert">{error}</p>}
          <button className="btn" onClick={onClose}>Cancelar</button>
          <button className="btn primary" onClick={() => void save()} disabled={saving} data-testid="entrance-save">{saving ? "Salvando…" : "Usar como entrada"}</button>
        </footer>
      </div>
    </div>,
    document.body,
  );
};

const DeleteSoundDialog = ({ sound, onDelete, onClose }: { sound: Sound; onDelete: () => Promise<void>; onClose: () => void }) => {
  const [error, setError] = useState<string | null>(null);
  const [deleting, setDeleting] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useDismiss(true, onClose, () => ref.current, () => true);
  const confirm = async () => {
    setDeleting(true);
    setError(null);
    try {
      await onDelete();
      onClose();
    } catch (e) {
      setError((e as Error).message);
      setDeleting(false);
    }
  };
  return createPortal(
    <div className="modal-backdrop" onClick={onClose}>
      <div ref={ref} className="modal modal-narrow" onClick={(e) => e.stopPropagation()} role="dialog" aria-label={`Excluir ${sound.name}`} data-testid="sound-delete-dialog">
        <header>
          <h2>Excluir som</h2>
        </header>
        <div className="form">
          <p className="entrance-pick"><span className="sound-emoji">{emojify(sound.emoji)}</span><strong>{sound.name}</strong></p>
          <p className="muted" style={{ margin: 0 }}>O som some do soundboard de todo mundo. Não dá pra desfazer.</p>
          <p className="muted small" style={{ margin: 0 }}>Dica: segure Shift ao clicar em Excluir para pular esta confirmação.</p>
        </div>
        <footer>
          {error && <p className="error modal-error" role="alert">{error}</p>}
          <button className="btn" autoFocus onClick={onClose}>Cancelar</button>
          <button className="btn danger" onClick={() => void confirm()} disabled={deleting} data-testid="sound-delete-confirm">{deleting ? "Excluindo…" : "Excluir"}</button>
        </footer>
      </div>
    </div>,
    document.body,
  );
};

const soundMeta = (sound: Sound) => `${sound.volume}% · ${formatTime(sound.durationMs)} · por ${sound.uploadedBy.name}`;

const MENU_WIDTH = 240;
const MENU_HEIGHT = 170;
const MENU_STOP_HEIGHT = 34;
const SoundContextMenu = ({ sound, at, entrance, playing, onEntrance, onEdit, onDelete, onClose }: { sound: Sound; at: { x: number; y: number }; entrance: boolean; playing: boolean; onEntrance: () => void; onEdit: () => void; onDelete: (instant: boolean) => void; onClose: () => void }) => {
  const ref = useRef<HTMLDivElement>(null);
  useDismiss(true, onClose, () => ref.current);
  const left = leftInside(at.x, MENU_WIDTH);
  const top = topInside(at.y, MENU_HEIGHT + (playing ? MENU_STOP_HEIGHT : 0));
  return createPortal(
    <div ref={ref} className="sound-menu" role="menu" aria-label={`Opções de ${sound.name}`} style={{ left, top }} data-testid="sound-menu" onContextMenu={(e) => e.preventDefault()}>
      <div className="sound-menu-head"><strong>{emojify(sound.emoji)} {sound.name}</strong><span>{soundMeta(sound)}</span></div>
      {playing && <button role="menuitem" className="sound-menu-stop" onClick={() => { onClose(); stopSound(sound.id); }} data-testid="sound-stop"><Icon name="stop" size={14} animate={false} />Parar de tocar</button>}
      <button role="menuitem" onClick={() => { onClose(); onEntrance(); }} data-testid="sound-entrance">{entrance ? "Tirar do som de entrada" : "Definir como som de entrada"}</button>
      <button role="menuitem" onClick={() => { onClose(); downloadSound(sound).catch((error: Error) => showNotice({ tone: "error", text: error.message })); }} data-testid="sound-download">Baixar</button>
      <button role="menuitem" onClick={() => { onClose(); onEdit(); }}>Editar</button>
      <button role="menuitem" className="danger" onClick={(e) => { onClose(); onDelete(e.shiftKey); }} data-testid="sound-delete">Excluir</button>
    </div>,
    document.body,
  );
};

const SoundPill = ({ sound, playing, loading, favorite, entrance, onPlay, onEntrance, onEdit, onDelete }: { sound: Sound; playing: boolean; loading: boolean; favorite: boolean; entrance: boolean; onPlay: () => void; onEntrance: () => void; onEdit: () => void; onDelete: (instant: boolean) => void }) => {
  const [menuAt, setMenuAt] = useState<{ x: number; y: number } | null>(null);
  return (
    <div
      className={`sound-tile ${playing ? "playing" : ""} ${loading ? "loading" : ""} ${favorite ? "favorite" : ""} ${entrance ? "entrance" : ""} ${menuAt ? "menu-open" : ""}`.replace(/\s+/g, " ").trim()}
      data-testid="sound-tile"
      onContextMenu={(e) => {
        e.preventDefault();
        setMenuAt({ x: e.clientX, y: e.clientY });
      }}
    >
      {entrance && <span className="sound-entrance-badge" title="Seu som de entrada" aria-label="Seu som de entrada"><Icon name="login" size={11} animate={false} /></span>}
      <button className="sound-play" onClick={onPlay} aria-label={`${sound.name}: tocar pra todo mundo`}>
        <span className="sound-emoji">{emojify(sound.emoji)}</span>
        <span className="sound-name">{sound.name}</span>
      </button>
      <div className="sound-hover">
        <button className="sound-hover-btn" onClick={() => void previewSound(sound.id)} title={`Prévia ${sound.name}`} aria-label={`Prévia de ${sound.name}, só pra você`} data-testid="sound-preview"><Icon name="speaker" size={14} animate={false} /></button>
        <button className="sound-hover-btn primary" onClick={onPlay} title="Tocar pra todo mundo" aria-label={`Tocar ${sound.name} pra todo mundo`} data-testid="sound-send"><Icon name="play" size={16} animate={false} /></button>
        <button className={`sound-hover-btn sound-star ${favorite ? "on" : ""}`.trim()} onClick={() => toggleFavorite(sound.id)} title={favorite ? "Tirar dos favoritos" : "Favoritar"} aria-label={favorite ? `Tirar ${sound.name} dos favoritos` : `Favoritar ${sound.name}`} aria-pressed={favorite} data-testid="sound-favorite"><Icon name="star" size={14} filled={favorite} animate={false} /></button>
      </div>
      {menuAt && <SoundContextMenu sound={sound} at={menuAt} entrance={entrance} playing={playing} onEntrance={onEntrance} onEdit={onEdit} onDelete={onDelete} onClose={() => setMenuAt(null)} />}
    </div>
  );
};

const VolumeButton = ({ volume, muted }: { volume: number; muted: boolean }) => {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useDismiss(open, () => setOpen(false), () => ref.current);
  const silent = muted || volume === 0;
  return (
    <div ref={ref} className="sound-volume">
      <button className={`icon-btn${silent ? " is-silent" : ""}`} onClick={() => setOpen((v) => !v)} title={muted ? "Sons silenciados pra você" : "Volume dos sons pra você"} aria-label="Volume dos sons pra você" aria-haspopup="dialog" aria-expanded={open} data-testid="sound-volume-btn">
        <Icon name={silent ? "headphonesOff" : "speaker"} size={20} animate={false} />
      </button>
      {open && (
        <div className="sound-volume-pop" role="dialog" aria-label="Volume dos sons pra você">
          <div className="sound-volume-row">
            <button className={`icon-btn${muted ? " is-active" : ""}`} onClick={() => setSoundboardMuted(!muted)} title={muted ? "Voltar a ouvir os sons" : "Silenciar todos os sons"} aria-label={muted ? "Voltar a ouvir os sons" : "Silenciar todos os sons"} aria-pressed={muted} data-testid="sound-mute-btn">
              <Icon name={muted ? "headphonesOff" : "headphones"} size={16} animate={false} />
            </button>
            <input type="range" min={0} max={100} value={volume} disabled={muted} aria-label="Volume dos sons pra você" onChange={(e) => setGlobalVolume(Number(e.target.value))} />
            <span>{volume}%</span>
          </div>
          <p className="muted small">{muted ? "Nenhum som toca pra você, nem os que alguém mandar." : "Todo som toca no seu volume, não no de quem mandou."}</p>
        </div>
      )}
    </div>
  );
};

type SectionId = "favorites" | "recents" | "all" | "results";
const SECTION_ICONS: Record<SectionId, IconName> = { favorites: "star", recents: "clock", all: "list", results: "search" };

const SoundSection = ({ id, title, collapsed, onToggle, children, empty }: { id: SectionId; title: string; collapsed: boolean; onToggle: () => void; children: ReactNode; empty: string | null }) => (
  <section className={`sound-section ${collapsed ? "collapsed" : ""}`.trim()} data-section={id} data-testid={`sound-section-${id}`}>
    <button className="sound-section-head" onClick={onToggle} aria-expanded={!collapsed}>
      <Icon name={SECTION_ICONS[id]} size={14} animate={false} />
      <span>{title}</span>
      <Icon name="chevronDown" size={14} animate={false} style={{ rotate: collapsed ? "-90deg" : "0deg", transition: "rotate 120ms" }} />
    </button>
    {!collapsed && (empty ? <p className="muted small sound-section-empty">{empty}</p> : <div className="sound-grid">{children}</div>)}
  </section>
);

export const Soundboard = ({ channelId, origin = "controls", onClose }: { channelId: string | null; origin?: "controls" | "panel"; onClose: () => void }) => {
  const { sounds, soundsLoaded, users, entranceSound } = useAppState();
  const board = useSoundboard();
  const [query, setQuery] = useState("");
  const [dialog, setDialog] = useState<{ open: boolean; sound: Sound | null }>({ open: false, sound: null });
  const [entranceDialog, setEntranceDialog] = useState<Sound | null>(null);
  const [confirmDelete, setConfirmDelete] = useState<Sound | null>(null);
  const [collapsed, setCollapsed] = useState<Partial<Record<SectionId, boolean>>>({});
  const listRef = useRef<HTMLDivElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  useDismiss(!dialog.open && entranceDialog === null && confirmDelete === null, onClose, () => panelRef.current, (target) => Boolean(target?.closest("[data-soundboard-trigger], .modal-backdrop, .sound-menu")));

  useEffect(() => {
    if (!soundsLoaded) loadSounds().then(() => preloadAll());
    else void preloadAll();
  }, [soundsLoaded]);

  const byId = useMemo(() => new Map(sounds.map((s) => [s.id, s])), [sounds]);
  const favorites = useMemo(() => board.favorites.map((id) => byId.get(id)).filter((s): s is Sound => s !== undefined), [board.favorites, byId]);
  const recents = useMemo(() => board.recents.map((id) => byId.get(id)).filter((s): s is Sound => s !== undefined), [board.recents, byId]);
  const all = useMemo(() => [...sounds].sort((a, b) => a.name.localeCompare(b.name, "pt")), [sounds]);
  const results = useMemo(() => {
    const q = query.trim().toLowerCase();
    return q ? all.filter((s) => s.name.toLowerCase().includes(q) || s.emoji.includes(q) || users[s.uploadedBy.id]?.name.toLowerCase().includes(q)) : null;
  }, [all, query, users]);

  const remove = async (sound: Sound) => {
    await api.deleteSound(sound.id);
    forgetSound(sound.id);
  };
  const toggleEntrance = async (sound: Sound) => {
    if (entranceSound?.id === sound.id) {
      await api.removeEntranceSound();
      setState({ entranceSound: null });
      return;
    }
    setEntranceDialog(sound);
  };
  const toggleSection = (id: SectionId) => setCollapsed((c) => ({ ...c, [id]: !c[id] }));
  const jumpTo = (id: SectionId) => {
    setCollapsed((c) => ({ ...c, [id]: false }));
    listRef.current?.querySelector(`[data-section="${id}"]`)?.scrollIntoView({ block: "start", behavior: "smooth" });
  };
  const pill = (sound: Sound) => (
    <SoundPill key={sound.id} sound={sound} playing={isSoundPlaying(board.playing, sound.id)} loading={Boolean(board.loading[sound.id])} favorite={board.favorites.includes(sound.id)} entrance={entranceSound?.id === sound.id} onPlay={() => void playSoundEverywhere(sound.id, channelId)} onEntrance={() => void toggleEntrance(sound)} onEdit={() => setDialog({ open: true, sound })} onDelete={(instant) => (instant ? void remove(sound).catch((error: Error) => showNotice({ tone: "error", text: error.message })) : setConfirmDelete(sound))} />
  );

  return (
    <div ref={panelRef} className={`soundboard ${origin === "panel" ? "from-panel" : ""}`.trim()} role="dialog" aria-label="Soundboard">
      <header>
        <div className="search">
          <Icon name="search" size={18} animate={false} />
          <input autoFocus aria-label="Buscar som" placeholder="Encontre o som perfeito" value={query} onChange={(e) => setQuery(e.target.value)} data-testid="sound-search" />
        </div>
        <VolumeButton volume={board.globalVolume} muted={board.muted} />
        <button className="icon-btn" title="Fechar" aria-label="Fechar soundboard" onClick={onClose}><Icon name="close" size={18} /></button>
      </header>
      {!channelId && <p className="muted small hint">Entre numa sala de voz pra todo mundo ouvir. Fora dela, o som toca só pra você.</p>}
      <div className="soundboard-body">
        <nav className="sound-rail" aria-label="Seções do soundboard">
          <button onClick={() => jumpTo("favorites")} title="Favoritos" aria-label="Ir pros favoritos" disabled={results !== null}><Icon name="star" size={18} animate={false} /></button>
          <button onClick={() => jumpTo("recents")} title="Recentes" aria-label="Ir pros recentes" disabled={results !== null}><Icon name="clock" size={18} animate={false} /></button>
          <button onClick={() => jumpTo("all")} title="Todos os sons" aria-label="Ir pra todos os sons" disabled={results !== null}><Icon name="list" size={18} animate={false} /></button>
          <span className="spacer" />
          <button className="sound-add" onClick={() => setDialog({ open: true, sound: null })} title="Adicionar som" aria-label="Adicionar som" data-testid="add-sound"><Icon name="plus" size={18} animate={false} /></button>
        </nav>
        <div ref={listRef} className="sound-sections">
          {results ? (
            <SoundSection id="results" title={`Resultados · ${results.length}`} collapsed={false} onToggle={() => undefined} empty={results.length === 0 ? "Nada com esse nome." : null}>{results.map(pill)}</SoundSection>
          ) : (
            <>
              <SoundSection id="favorites" title="Favoritos" collapsed={Boolean(collapsed.favorites)} onToggle={() => toggleSection("favorites")} empty={favorites.length === 0 ? "Passe o mouse num som e clique na estrela. Só você vê os seus favoritos." : null}>{favorites.map(pill)}</SoundSection>
              {recents.length > 0 && <SoundSection id="recents" title="Recentes" collapsed={Boolean(collapsed.recents)} onToggle={() => toggleSection("recents")} empty={null}>{recents.map(pill)}</SoundSection>}
              <SoundSection id="all" title={`Todos os sons · ${all.length}`} collapsed={Boolean(collapsed.all)} onToggle={() => toggleSection("all")} empty={all.length === 0 ? "Nenhum som ainda. Adicione o primeiro no + da esquerda." : null}>{all.map(pill)}</SoundSection>
            </>
          )}
        </div>
      </div>
      {dialog.open && <SoundDialog sound={dialog.sound} onClose={() => setDialog({ open: false, sound: null })} />}
      {entranceDialog && <EntranceDialog sound={entranceDialog} onClose={() => setEntranceDialog(null)} />}
      {confirmDelete && <DeleteSoundDialog sound={confirmDelete} onDelete={() => remove(confirmDelete)} onClose={() => setConfirmDelete(null)} />}
    </div>
  );
};
