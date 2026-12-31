import { useEffect, useRef, useState, type ReactNode } from "react";
import { GameController, GearSix, Hash, Headphones, MagnifyingGlass, Newspaper, Plus, Trash } from "@phosphor-icons/react";
import { customStatusOf, presenceLabel, type Channel, type Message } from "@parrot/shared";
import { Avatar } from "../components/Avatar";
import { DisplayName } from "../components/DisplayName";
import { AnimatePresence, ModalBox, PageBackdrop } from "../components/Motion";
import { TileMenu } from "../components/TileMenu";
import { UserPanelMenu } from "../components/UserPanelMenu";
import { api, openChannel } from "../lib/api";
import { askIfBack } from "../lib/custom-status";
import { firstName } from "../lib/bubbles";
import { keyProps } from "../lib/keys";
import { decodeMentions } from "../lib/markup";
import { hasExtension } from "../lib/extensions";
import { gameStore, useGameStore } from "../lib/game-store";
import { NEWS_VIEW, openNews, unseenHighlights } from "../lib/news";
import { useStoreGames, waitsForMe } from "../lib/store-games/store";
import { openProfileCard } from "../lib/profile";
import { useAppState } from "../lib/store";
import { Emoji } from "../lib/twemoji";
import { useVoiceState } from "../lib/voice";
import type { Scene } from "./model";

const ICON = { size: 20, weight: "bold" } as const;

const plural = (count: number, one: string, many: string) => `${count} ${count === 1 ? one : many}`;

export const BLANK_LINE = "\u00a0";

export const roomSummary = (scene: Scene) => {
  if (!scene.ready) return BLANK_LINE;
  if (scene.total === 0) return "Ninguém agora";
  const people = plural(scene.total, "pessoa", "pessoas");
  return scene.bubbles > 0 ? `${people}, ${plural(scene.bubbles, "bolha", "bolhas")}` : people;
};

const previewOf = (message: Message | undefined) => {
  if (!message) return "";
  const text = decodeMentions(message.content).replace(/\s+/g, " ").trim();
  const body = text || (message.attachments.length > 0 ? plural(message.attachments.length, "arquivo", "arquivos") : "");
  return body ? `${firstName(message.author.name)}: ${body}` : "";
};

const Badge = ({ count, label, strong }: { count: number; label: string; strong: boolean }) => (count > 0 ? <span className={`rv-badge ${strong ? "strong" : ""}`} aria-label={label}>{count > 99 ? "99+" : count}</span> : null);

const Row = ({ icon, name, hint, active, unread, badge, onClick, onMenu, testId }: { icon: ReactNode; name: string; hint: string; active: boolean; unread: boolean; badge?: ReactNode; onClick: () => void; onMenu?: (x: number, y: number) => void; testId: string }) => (
  <li>
    <button
      type="button"
      className={`rv-row ${active ? "active" : ""} ${unread ? "unread" : ""}`}
      aria-current={active ? "page" : undefined}
      onClick={onClick}
      onContextMenu={
        onMenu &&
        ((event) => {
          event.preventDefault();
          onMenu(event.clientX, event.clientY);
        })
      }
      data-testid={testId}
    >
      <span className="rv-row-icon" aria-hidden="true">{icon}</span>
      <span className="rv-row-text">
        <strong>{name}</strong>
        {hint && <small>{hint}</small>}
      </span>
      {badge}
    </button>
  </li>
);

const NewChannel = ({ onDone }: { onDone: () => void }) => {
  const [name, setName] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const create = async () => {
    if (!name.trim() || saving) return;
    setSaving(true);
    try {
      const channel = await api.createChannel(name.trim());
      onDone();
      await openChannel(channel.id);
    } catch (failure) {
      setError((failure as Error).message);
      setSaving(false);
    }
  };
  return (
    <form className="rv-new" onSubmit={(event) => { event.preventDefault(); void create(); }}>
      <input autoFocus value={name} placeholder="nome-do-canal" aria-label="Nome do canal novo" aria-invalid={error !== null} onChange={(event) => setName(event.target.value)} onKeyDown={(event) => event.key === "Escape" && onDone()} data-testid="new-channel-name" />
      {error && <p className="error" role="alert">{error}</p>}
      <span className="rv-new-actions">
        <button type="button" className="rv-btn" onClick={onDone}>Cancelar</button>
        <button type="submit" className="rv-btn primary" disabled={!name.trim() || saving} data-testid="new-channel-submit">Criar</button>
      </span>
    </form>
  );
};

const DeleteChannel = ({ channel, onClose }: { channel: Channel; onClose: () => void }) => {
  const [error, setError] = useState<string | null>(null);
  const remove = () => api.deleteChannel(channel.id).then(onClose, (failure: Error) => setError(failure.message));
  return (
    <PageBackdrop onClick={onClose}>
      <ModalBox className="modal modal-narrow" onClick={(event) => event.stopPropagation()} role="dialog" aria-label={`Excluir ${channel.name}`} data-testid="delete-channel-dialog">
        <header><h2>Excluir {channel.name}</h2></header>
        <div className="form">
          <p className="muted" style={{ margin: 0 }}>Todas as mensagens de {channel.name} somem para todo mundo. Não dá para desfazer.</p>
          {error && <p className="error" role="alert">{error}</p>}
        </div>
        <footer>
          <button type="button" className="btn" onClick={onClose}>Cancelar</button>
          <button type="button" className="btn danger" onClick={() => void remove()} data-testid="delete-channel-confirm">Excluir</button>
        </footer>
      </ModalBox>
    </PageBackdrop>
  );
};

const Me = ({ onOpenSettings }: { onOpenSettings: () => void }) => {
  const { me } = useAppState();
  const [menuAt, setMenuAt] = useState<{ x: number; y: number } | null>(null);
  if (!me) return null;
  const status = customStatusOf(me);
  return (
    <footer className="rv-me">
      <button
        type="button"
        className="rv-me-open"
        aria-haspopup="dialog"
        aria-expanded={menuAt !== null}
        aria-label="Seu status e perfil"
        onClick={(event) => {
          const rect = event.currentTarget.getBoundingClientRect();
          setMenuAt((open) => (open ? null : { x: rect.left, y: rect.top - 8 }));
        }}
        data-testid="user-panel-open"
      >
        <Avatar user={me} size={40} online />
        <span className="rv-row-text">
          <strong><DisplayName user={me} /></strong>
          <small>{status ? <><Emoji emoji={status.emoji} /> {status.text}</> : presenceLabel(me.status)}</small>
        </span>
      </button>
      <button type="button" className="rv-icon" title="Configurações" aria-label="Configurações" onClick={onOpenSettings} data-testid="open-settings"><GearSix {...ICON} /></button>
      <AnimatePresence>
        {menuAt && (
          <TileMenu key="me" x={menuAt.x} y={menuAt.y} openUp onClose={() => setMenuAt(null)}>
            <UserPanelMenu me={me} onClose={() => setMenuAt(null)} onOpenProfile={(rect) => openProfileCard(me.id, rect)} />
          </TileMenu>
        )}
      </AnimatePresence>
    </footer>
  );
};

export const Rail = ({ scene, onRoom, onPick, onSearch, onOpenSettings }: { scene: Scene; onRoom: () => void; onPick: () => void; onSearch: () => void; onOpenSettings: () => void }) => {
  const { channels, activeChannelId, messages, latest, unread, mentions, news, newsChannelId, me, extensions } = useAppState();
  const { micEnabled, channelId } = useVoiceState();
  const [creating, setCreating] = useState(false);
  const [menu, setMenu] = useState<{ channel: Channel; x: number; y: number } | null>(null);
  const [deleting, setDeleting] = useState<Channel | null>(null);
  const micWasOn = useRef(micEnabled);
  useEffect(() => {
    const wasOn = micWasOn.current;
    micWasOn.current = micEnabled;
    if (!wasOn && micEnabled && channelId) askIfBack();
  }, [micEnabled, channelId]);
  const talks = channels.filter((channel) => channel.kind === "text" && channel.id !== newsChannelId);
  const inRoom = activeChannelId === null || channels.some((channel) => channel.id === activeChannelId && channel.kind === "voice");
  const roomUnread = scene.room ? unread[scene.room.id] ?? 0 : 0;
  const unseen = unseenHighlights(news).length;
  const storeOpen = useGameStore();
  const gamesWaiting = useStoreGames().games?.filter(waitsForMe).length ?? 0;
  return (
    <aside className="rv-rail rv-glass" aria-label="Sala e conversas">
      <header className="rv-rail-head">
        <span className="rv-seal" aria-hidden="true" />
        <strong>Revoada</strong>
        <button type="button" className="rv-icon" title="Buscar" aria-label="Buscar canal ou pessoa" onClick={onSearch} data-testid="open-switcher" {...keyProps("search")}><MagnifyingGlass {...ICON} /></button>
      </header>
      <nav className="rv-rail-list" aria-label="Conversas">
        <ul>
          <Row icon={<Headphones {...ICON} />} name="Sala" hint={roomSummary(scene)} active={inRoom} unread={!inRoom && roomUnread > 0} badge={!inRoom && <Badge count={roomUnread} label={`${roomUnread} mensagens novas`} strong={false} />} onClick={onRoom} testId="open-room" />
          {talks.map((channel) => {
            const active = channel.id === activeChannelId;
            const count = active ? 0 : unread[channel.id] ?? 0;
            const calls = active ? 0 : mentions[channel.id] ?? 0;
            return (
              <Row
                key={channel.id}
                icon={<Hash {...ICON} />}
                name={channel.name}
                hint={previewOf(messages[channel.id]?.at(-1) ?? latest[channel.id])}
                active={active}
                unread={count > 0}
                badge={<Badge count={calls || count} label={calls ? `${calls} menções` : `${count} mensagens novas`} strong={calls > 0} />}
                onClick={() => { onPick(); void openChannel(channel.id); }}
                onMenu={me?.isAdmin ? (x, y) => setMenu({ channel, x, y }) : undefined}
                testId={`channel-${channel.id}`}
              />
            );
          })}
          {hasExtension(extensions, "news") && <Row icon={<Newspaper {...ICON} />} name="Notícias" hint={unseen > 0 ? "Destaques de hoje" : ""} active={activeChannelId === NEWS_VIEW} unread={unseen > 0} badge={<Badge count={unseen} label={plural(unseen, "destaque novo", "destaques novos")} strong={false} />} onClick={() => { onPick(); void openNews(); }} testId="news-entry" />}
          {hasExtension(extensions, "store") && <Row icon={<GameController {...ICON} />} name="Jogos" hint={gamesWaiting > 0 ? "Para você aprovar" : ""} active={storeOpen} unread={gamesWaiting > 0} badge={<Badge count={gamesWaiting} label={plural(gamesWaiting, "jogo para aprovar", "jogos para aprovar")} strong={false} />} onClick={gameStore.open} testId="games-entry" />}
        </ul>
        {creating ? <NewChannel onDone={() => setCreating(false)} /> : <button type="button" className="rv-row quiet" onClick={() => setCreating(true)} data-testid="create-text"><span className="rv-row-icon" aria-hidden="true"><Plus {...ICON} /></span><span className="rv-row-text">Novo canal</span></button>}
      </nav>
      <Me onOpenSettings={onOpenSettings} />
      <AnimatePresence>
        {menu && (
          <TileMenu key="menu" x={menu.x} y={menu.y} onClose={() => setMenu(null)}>
            <div className="rv-menu" role="menu" aria-label={`Ações de ${menu.channel.name}`}>
              <button type="button" role="menuitem" className="rv-item danger" onClick={() => { setDeleting(menu.channel); setMenu(null); }} data-testid="channel-menu-delete"><Trash {...ICON} /><span className="rv-item-text">Excluir canal</span></button>
            </div>
          </TileMenu>
        )}
        {deleting && <DeleteChannel key="delete" channel={deleting} onClose={() => setDeleting(null)} />}
      </AnimatePresence>
    </aside>
  );
};
