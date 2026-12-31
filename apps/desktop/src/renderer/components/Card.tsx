import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent, type KeyboardEvent as ReactKeyboardEvent, type ReactNode } from "react";
import { newsToneOf, newsTopicsInOrder, PLAYER_STATE_LABELS, isSeekablePlayer, seekActionId, type CardAction, type CardActionIcon, type CardTrack, type Message, type MessageCard as MessageCardData, type NewsItem, type PlayerCard } from "@parrot/shared";
import { showNotice } from "../lib/rooms";
import { useAppState } from "../lib/store";
import { Icon, type IconName } from "./Icon";

type QueuedCard = Extract<MessageCardData, { kind: "queued" }>;
type QueueCard = Extract<MessageCardData, { kind: "queue" }>;
type NoteCard = Extract<MessageCardData, { kind: "note" }>;
type HelpCard = Extract<MessageCardData, { kind: "help" }>;
type NewsCard = Extract<MessageCardData, { kind: "news" }>;
export type OnAction = (actionId: string) => Promise<unknown>;

const ACTION_ICONS: Record<CardActionIcon, IconName> = { play: "play", pause: "pause", skip: "skipNext", stop: "stop", radio: "radio", queue: "queueMusic", thumbsDown: "thumbDown", replay: "replay", plus: "plus", trash: "delete", up: "arrowUp", enter: "login", leave: "logout", help: "help", back10: "back10", forward10: "forward10", mic: "mic" };

const SEEK_STEP_MS = 5000;
const SEEK_PAGE_MS = 30000;
const SEEK_SETTLE_MS = 6000;

const pad = (n: number) => String(n).padStart(2, "0");
export const formatTime = (ms: number) => {
  const total = Math.max(0, Math.floor(ms / 1000));
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const seconds = total % 60;
  return hours > 0 ? `${hours}:${pad(minutes)}:${pad(seconds)}` : `${minutes}:${pad(seconds)}`;
};
export const joinMeta = (parts: (string | null | undefined)[]) => parts.filter(Boolean).join(" · ");
export const requesterOf = (track: CardTrack, capitalized: boolean) => {
  if (track.radio) return capitalized ? "Sugestão do rádio" : "sugestão do rádio";
  if (!track.by) return "";
  return `${capitalized ? "Pedido" : "pedido"} por ${track.by}`;
};
const withCode = (line: string): ReactNode[] => line.split(/`([^`]+)`/g).map((part, index) => (index % 2 === 1 ? <code key={index}>{part}</code> : part));

export const TrackTitle = ({ track, className = "" }: { track: CardTrack; className?: string }) => {
  const url = track.url;
  if (!url) return <span className={`card-title ${className}`.trim()} title={track.title}>{track.title}</span>;
  return (
    <a className={`card-title ${className}`.trim()} href={url} title={track.title} onClick={(e) => { e.preventDefault(); window.parrot.openExternal(url); }}>
      {track.title}
    </a>
  );
};

export const Cover = ({ track, iconSize }: { track: CardTrack; iconSize: number }) => {
  const [broken, setBroken] = useState(false);
  const url = broken ? null : track.thumbUrl;
  return (
    <span className={`card-cover ${url ? "" : "empty"}`} aria-hidden="true">
      {url ? <img src={url} alt="" loading="lazy" referrerPolicy="no-referrer" onError={() => setBroken(true)} /> : <Icon name="music" size={iconSize} />}
    </span>
  );
};

export const CardActions = ({ actions, onAction, round = false, className = "", testIdPrefix = "card-action" }: { actions: CardAction[]; onAction: OnAction; round?: boolean; className?: string; testIdPrefix?: string }) => {
  const [busy, setBusy] = useState<string | null>(null);
  if (actions.length === 0) return null;
  const run = async (action: CardAction) => {
    if (busy || action.disabled) return;
    setBusy(action.id);
    try {
      await onAction(action.id);
    } catch (error) {
      showNotice({ tone: "error", text: (error as Error).message });
    } finally {
      setBusy(null);
    }
  };
  return (
    <div className={`card-actions ${round ? "round" : ""} ${className}`.replace(/\s+/g, " ").trim()}>
      {actions.map((action) => {
        const isBusy = busy === action.id;
        const iconName = action.icon ? ACTION_ICONS[action.icon] : null;
        const iconOnly = round && iconName !== null;
        return (
          <button
            key={action.id}
            type="button"
            className={`card-btn ${iconOnly ? "round" : ""} ${action.style ?? ""} ${action.active ? "active" : ""} ${isBusy ? "busy" : ""}`.replace(/\s+/g, " ").trim()}
            title={action.label}
            aria-label={action.label}
            aria-pressed={action.active === undefined ? undefined : action.active}
            aria-busy={isBusy || undefined}
            data-icon={action.icon}
            disabled={action.disabled}
            onClick={() => void run(action)}
            data-testid={`${testIdPrefix}-${action.id}`}
          >
            {iconName && <Icon name={iconName} size={iconOnly ? 20 : 16} />}
            {!iconOnly && <span>{action.label}</span>}
          </button>
        );
      })}
    </div>
  );
};

export const elapsedOf = (card: PlayerCard) => (card.state === "playing" ? card.positionMs + Math.max(0, Date.now() - Date.parse(card.at)) : card.positionMs);

const useElapsed = (card: PlayerCard) => {
  const [elapsed, setElapsed] = useState(() => elapsedOf(card));
  useEffect(() => {
    setElapsed(elapsedOf(card));
    if (card.state !== "playing") return;
    const timer = setInterval(() => setElapsed(elapsedOf(card)), 1000);
    return () => clearInterval(timer);
  }, [card]);
  return elapsed;
};

export const isPlayerDone = (card: PlayerCard) => card.state === "ended" || card.state === "skipped" || card.state === "stopped";

export const usePlayerProgress = (card: PlayerCard, overrideMs: number | null = null) => {
  const duration = card.track.durationMs;
  const live = useElapsed(card);
  const raw = overrideMs ?? live;
  const elapsed = card.state === "ended" && duration ? duration : duration ? Math.min(raw, duration) : raw;
  const percent = duration === null ? null : card.state === "ended" ? 100 : Math.min(100, (elapsed / duration) * 100);
  return { done: isPlayerDone(card), duration, elapsed, percent, durationLabel: duration ? formatTime(duration) : "" };
};

const useSeek = (card: PlayerCard, onAction?: OnAction) => {
  const enabled = Boolean(onAction) && isSeekablePlayer(card);
  const duration = card.track.durationMs ?? 0;
  const bar = useRef<HTMLDivElement>(null);
  const [dragMs, setDragMs] = useState<number | null>(null);
  const [sent, setSent] = useState<{ ms: number; at: string } | null>(null);

  useEffect(() => {
    if (!sent) return;
    if (card.at !== sent.at) {
      setSent(null);
      return;
    }
    const timer = setTimeout(() => setSent(null), SEEK_SETTLE_MS);
    return () => clearTimeout(timer);
  }, [card.at, sent]);

  const clamp = (ms: number) => Math.max(0, Math.min(duration, Math.round(ms)));
  const msAt = (clientX: number) => {
    const box = bar.current?.getBoundingClientRect();
    if (!box || box.width === 0) return 0;
    return clamp(((clientX - box.left) / box.width) * duration);
  };
  const commit = (ms: number) => {
    const target = clamp(ms);
    setSent({ ms: target, at: card.at });
    onAction?.(seekActionId(target)).catch((error) => {
      setSent(null);
      showNotice({ tone: "error", text: (error as Error).message });
    });
  };

  const onPointerDown = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (event.button !== 0) return;
    event.preventDefault();
    bar.current?.focus();
    event.currentTarget.setPointerCapture(event.pointerId);
    setDragMs(msAt(event.clientX));
  };
  const onPointerMove = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (dragMs === null) return;
    setDragMs(msAt(event.clientX));
  };
  const onPointerUp = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (dragMs === null) return;
    event.currentTarget.releasePointerCapture(event.pointerId);
    const target = msAt(event.clientX);
    setDragMs(null);
    commit(target);
  };
  const onKeyDown = (event: ReactKeyboardEvent<HTMLDivElement>) => {
    const from = dragMs ?? sent?.ms ?? elapsedOf(card);
    const step =
      event.key === "ArrowLeft" ? -SEEK_STEP_MS
      : event.key === "ArrowRight" ? SEEK_STEP_MS
      : event.key === "PageDown" ? -SEEK_PAGE_MS
      : event.key === "PageUp" ? SEEK_PAGE_MS
      : null;
    const absolute = event.key === "Home" ? 0 : event.key === "End" ? duration : null;
    if (step === null && absolute === null) return;
    event.preventDefault();
    commit(absolute ?? from + (step ?? 0));
  };

  return { enabled, bar, overrideMs: dragMs ?? sent?.ms ?? null, dragging: dragMs !== null, handlers: { onPointerDown, onPointerMove, onPointerUp, onPointerCancel: onPointerUp, onKeyDown } };
};

const PlayerEyebrow = ({ card }: { card: PlayerCard }) => (
  <span className={`card-eyebrow state-${card.state}`}>
    {card.state === "playing" && <span className="card-eq" aria-hidden="true"><i /><i /><i /></span>}
    {card.state === "paused" && <Icon name="pause" size={12} />}
    <span className="card-eyebrow-text">{PLAYER_STATE_LABELS[card.state]}{card.track.radio ? " · Rádio" : ""}</span>
  </span>
);

export const PlayerProgress = ({ card, onAction, testId = "player-progress" }: { card: PlayerCard; onAction?: OnAction; testId?: string }) => {
  const seek = useSeek(card, onAction);
  const { done, duration, elapsed, percent, durationLabel } = usePlayerProgress(card, seek.overrideMs);
  const label = durationLabel ? `${formatTime(elapsed)} de ${durationLabel}` : formatTime(elapsed);
  return (
    <>
      <div
        ref={seek.bar}
        className={`card-progress-bar ${percent === null ? "indeterminate" : ""} ${seek.enabled ? "seekable" : ""} ${seek.dragging ? "dragging" : ""}`.replace(/\s+/g, " ").trim()}
        role={seek.enabled ? "slider" : "progressbar"}
        aria-label={seek.enabled ? "Posição da música" : "Progresso da música"}
        aria-valuemin={0}
        aria-valuemax={duration ? Math.round(duration / 1000) : undefined}
        aria-valuenow={Math.round(elapsed / 1000)}
        aria-valuetext={label}
        tabIndex={seek.enabled ? 0 : undefined}
        data-testid={testId}
        {...(seek.enabled ? seek.handlers : {})}
      >
        <span className="card-progress-fill" style={percent === null ? undefined : { width: `${percent}%` }} data-testid={`${testId}-fill`} />
        {percent !== null && !done && <span className="card-progress-knob" style={{ left: `${percent}%` }} />}
      </div>
      <div className="card-times"><span>{formatTime(elapsed)}</span><span>{durationLabel}</span></div>
    </>
  );
};

const Player = ({ card, onAction }: { card: PlayerCard; onAction: OnAction }) => {
  const done = isPlayerDone(card);
  const durationLabel = card.track.durationMs ? formatTime(card.track.durationMs) : "";
  const meta = done ? joinMeta([durationLabel, requesterOf(card.track, false)]) : joinMeta([requesterOf(card.track, true), card.track.source, durationLabel]);
  return (
    <div className={`card card-player state-${card.state} ${done ? "done" : ""}`.trim()} data-testid="card-player" data-state={card.state}>
      {card.track.thumbUrl && <span className="card-player-bg" style={{ backgroundImage: `url("${card.track.thumbUrl}")` }} aria-hidden="true" />}
      <div className="card-player-main">
        <Cover key={card.track.thumbUrl ?? ""} track={card.track} iconSize={done ? 22 : 44} />
        <div className="card-player-info">
          <span className="card-player-line">
            <PlayerEyebrow card={card} />
            <TrackTitle track={card.track} />
          </span>
          {meta && <span className="card-sub">{meta}</span>}
          <div className="card-progress" aria-hidden={done || undefined}>
            <div className="card-progress-inner">
              <PlayerProgress card={card} onAction={onAction} />
            </div>
          </div>
        </div>
      </div>
      {(card.actions.length > 0 || card.queueLength > 0) && (
        <div className="card-player-foot">
          <CardActions actions={card.actions} onAction={onAction} round={!done} />
          {card.queueLength > 0 && <span className="card-queue-hint"><Icon name="queueMusic" size={14} />+{card.queueLength} na fila</span>}
        </div>
      )}
    </div>
  );
};

const Queued = ({ card, onAction }: { card: QueuedCard; onAction: OnAction }) => (
  <div className="card card-queued" data-testid="card-queued">
    <Cover key={card.track.thumbUrl ?? ""} track={card.track} iconSize={24} />
    <div className="card-queued-info">
      <span className="card-chip">Na fila <b>#{card.position}</b></span>
      <TrackTitle track={card.track} />
      <span className="card-sub">{joinMeta([requesterOf(card.track, false), card.track.durationMs ? formatTime(card.track.durationMs) : ""])}</span>
    </div>
    <CardActions actions={card.actions} onAction={onAction} className="card-queued-actions" />
  </div>
);

const QueueRow = ({ track, slot }: { track: CardTrack; slot: ReactNode }) => (
  <>
    <span className="card-queue-num">{slot}</span>
    <Cover key={track.thumbUrl ?? ""} track={track} iconSize={16} />
    <div className="card-queue-text">
      <TrackTitle track={track} />
      <span className="card-sub">{joinMeta([requesterOf(track, false), track.source])}</span>
    </div>
    {track.durationMs && <span className="card-queue-dur">{formatTime(track.durationMs)}</span>}
  </>
);

const Queue = ({ card, onAction }: { card: QueueCard; onAction: OnAction }) => {
  const count = card.items.length;
  const summary = joinMeta([count === 0 ? "nada a seguir" : `${count} a seguir`, card.radio ? "rádio ligado" : ""]);
  return (
    <div className="card card-queue" data-testid="card-queue">
      <div className="card-queue-head">
        <Icon name="queueMusic" size={18} />
        <strong>Fila</strong>
        <span className="card-sub">{summary}</span>
      </div>
      {card.current && (
        <div className="card-queue-section">
          <span className="card-queue-label">Agora</span>
          <div className="card-queue-now"><QueueRow track={card.current} slot={<span className="card-eq" aria-hidden="true"><i /><i /><i /></span>} /></div>
        </div>
      )}
      <div className="card-queue-section">
        <span className="card-queue-label">A seguir</span>
        {count === 0 ? (
          <p className="card-queue-empty">Fila vazia{card.radio ? " — o rádio escolhe a próxima" : ""}</p>
        ) : (
          <ol className="card-queue-list">
            {card.items.map((track, index) => (
              <li key={`${index}-${track.url ?? track.title}`}><QueueRow track={track} slot={index + 1} /></li>
            ))}
          </ol>
        )}
      </div>
      <CardActions actions={card.actions} onAction={onAction} className="card-foot" />
    </div>
  );
};

const Note = ({ card, onAction }: { card: NoteCard; onAction: OnAction }) => (
  <div className={`card card-note tone-${card.tone}`} data-testid="card-note" data-tone={card.tone}>
    {card.emoji && <span className="card-note-emoji" aria-hidden="true">{card.emoji}</span>}
    <div className="card-note-body">
      <strong className="card-note-title">{card.title}</strong>
      {card.text && <p className="card-note-text">{card.text}</p>}
      <CardActions actions={card.actions} onAction={onAction} className="card-note-actions" />
    </div>
  </div>
);

const Help = ({ card, onAction }: { card: HelpCard; onAction: OnAction }) => (
  <div className="card card-help" data-testid="card-help">
    <div className="card-help-head"><Icon name="help" size={18} /><strong>{card.title}</strong></div>
    {card.sections.map((section, index) => (
      <section key={index} className="card-help-section">
        {section.title && <h4>{section.title}</h4>}
        <ul>{section.lines.map((line, lineIndex) => <li key={lineIndex}>{withCode(line)}</li>)}</ul>
      </section>
    ))}
    <CardActions actions={card.actions} onAction={onAction} className="card-foot" />
  </div>
);

const NewsThumb = ({ url }: { url: string }) => {
  const [broken, setBroken] = useState(false);
  if (broken) return null;
  return (
    <span className="card-news-thumb" aria-hidden="true">
      <img src={url} alt="" loading="lazy" referrerPolicy="no-referrer" onError={() => setBroken(true)} />
    </span>
  );
};

const ExternalLink = ({ url, className, children }: { url: string | null; className: string; children: ReactNode }) =>
  url ? (
    <a className={className} href={url} onClick={(e) => { e.preventDefault(); window.parrot.openExternal(url); }}>{children}</a>
  ) : (
    <span className={className}>{children}</span>
  );

const NewsRow = ({ item }: { item: NewsItem }) => (
  <li className="card-news-item" data-testid="card-news-item">
    <div className="card-news-text">
      <ExternalLink url={item.url} className="card-news-headline">{item.headline}</ExternalLink>
      {item.summary && <p className="card-news-summary">{item.summary}</p>}
      {item.source && <span className="card-news-source">{item.source}</span>}
    </div>
    {item.imageUrl && <NewsThumb key={item.imageUrl} url={item.imageUrl} />}
  </li>
);

const LaunchRow = ({ item }: { item: NewsItem }) => (
  <li className="card-news-launch" data-testid="card-news-item">
    <span className="card-news-initial" aria-hidden="true">{[...item.headline][0]?.toUpperCase()}</span>
    <div className="card-news-text">
      <ExternalLink url={item.url} className="card-news-launch-name">{item.headline}</ExternalLink>
      {item.summary && <span className="card-news-launch-tagline">{item.summary}</span>}
    </div>
  </li>
);

const News = ({ card, onAction }: { card: NewsCard; onAction: OnAction }) => {
  const { newsTopics } = useAppState();
  const groups = newsTopicsInOrder(card.items, newsTopics).map((topic) => ({ topic, items: card.items.filter((item) => item.topic === topic.id) }));
  return (
    <div className="card card-news" data-testid="card-news">
      <header className="card-news-head">
        <div className="card-news-titlebar">
          <strong className="card-news-title">{card.title}</strong>
          {card.date && <span className="card-news-date">{card.date}</span>}
        </div>
        {card.intro && <p className="card-news-intro">{card.intro}</p>}
      </header>
      {groups.map((group) => (
        <section key={group.topic.id} className={`card-news-section tone-${newsToneOf(newsTopics, group.topic.id)}`} data-testid={`card-news-${group.topic.id}`}>
          <h4 className="card-news-topic"><span className="card-news-dot" aria-hidden="true" />{group.topic.title}</h4>
          {group.topic.launches ? (
            <ul className="card-news-launches">
              {group.items.map((item, index) => <LaunchRow key={`${index}-${item.url ?? item.headline}`} item={item} />)}
            </ul>
          ) : (
            <ul className="card-news-list">
              {group.items.map((item, index) => <NewsRow key={`${index}-${item.url ?? item.headline}`} item={item} />)}
            </ul>
          )}
        </section>
      ))}
      <CardActions actions={card.actions} onAction={onAction} className="card-foot" />
    </div>
  );
};

export const MessageCard = ({ card, onAction }: { card: MessageCardData; message: Message; onAction: OnAction }) => {
  switch (card.kind) {
    case "player":
      return <Player card={card} onAction={onAction} />;
    case "queued":
      return <Queued card={card} onAction={onAction} />;
    case "queue":
      return <Queue card={card} onAction={onAction} />;
    case "note":
      return <Note card={card} onAction={onAction} />;
    case "help":
      return <Help card={card} onAction={onAction} />;
    case "news":
      return <News card={card} onAction={onAction} />;
  }
};
