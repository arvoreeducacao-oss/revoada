import { useEffect, useMemo, useRef, useState } from "react";
import { CHANNEL_MEDIA_PAGE, attachmentMediaKind, isAttachmentVideoMime, type Attachment, type Channel, type ChannelMediaItem, type ChannelMediaKind } from "@parrot/shared";
import { useAppState } from "../lib/store";
import { api } from "../lib/api";
import { Icon } from "./Icon";
import { Lightbox } from "./Lightbox";
import { formatSize } from "./Attachments";

const TABS: { kind: ChannelMediaKind; label: string; empty: string }[] = [
  { kind: "all", label: "Tudo", empty: "Ninguém compartilhou nada aqui ainda." },
  { kind: "image", label: "Imagens", empty: "Nenhuma imagem por aqui." },
  { kind: "media", label: "Mídias", empty: "Nenhum vídeo ou áudio por aqui." },
  { kind: "file", label: "Documentos", empty: "Nenhum documento por aqui." },
];

const monthFormat = new Intl.DateTimeFormat("pt-BR", { month: "long", year: "numeric" });
const dateFormat = new Intl.DateTimeFormat("pt-BR", { day: "2-digit", month: "2-digit", year: "numeric" });

const byMonth = (items: ChannelMediaItem[]) => {
  const groups: { label: string; items: ChannelMediaItem[] }[] = [];
  for (const item of items) {
    const label = monthFormat.format(new Date(item.createdAt));
    const last = groups[groups.length - 1];
    if (last?.label === label) last.items.push(item);
    else groups.push({ label, items: [item] });
  }
  return groups;
};

const openFile = (attachment: Attachment) => window.parrot.openExternal(api.attachmentUrl(attachment.url));

const MediaTile = ({ item, onOpen }: { item: ChannelMediaItem; onOpen: (attachment: Attachment) => void }) => {
  const url = api.attachmentUrl(item.attachment.url);
  const video = isAttachmentVideoMime(item.attachment.mime);
  return (
    <button className="media-tile" onClick={() => onOpen(item.attachment)} title={`${item.attachment.name} · ${item.author.name}`} aria-label={`${video ? "Vídeo" : "Imagem"} ${item.attachment.name}, de ${item.author.name}`} data-testid={`media-tile-${item.attachment.id}`}>
      {video ? <video src={url} muted playsInline preload="metadata" aria-hidden="true" /> : <img src={url} alt="" loading="lazy" />}
      {video && <span className="media-tile-play" aria-hidden="true"><Icon name="play" size={18} animate={false} /></span>}
    </button>
  );
};

const FileRow = ({ item }: { item: ChannelMediaItem }) => (
  <button className="media-file" onClick={() => openFile(item.attachment)} title={`Abrir ${item.attachment.name}`} data-testid={`media-file-${item.attachment.id}`}>
    <span className="attachment-file-icon"><Icon name={item.attachment.mime.startsWith("audio/") ? "music" : "file"} size={22} animate={false} /></span>
    <span className="media-file-text">
      <strong>{item.attachment.name}</strong>
      <small>{formatSize(item.attachment.size)} · {item.author.name} · {dateFormat.format(new Date(item.createdAt))}</small>
    </span>
    <Icon name="download" size={18} animate={false} />
  </button>
);

export const MediaPanel = ({ channel }: { channel: Channel }) => {
  const { messages } = useAppState();
  const [kind, setKind] = useState<ChannelMediaKind>("all");
  const [items, setItems] = useState<ChannelMediaItem[] | null>(null);
  const [hasMore, setHasMore] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [lightbox, setLightbox] = useState<Attachment | null>(null);
  const [error, setError] = useState<string | null>(null);
  const signature = useMemo(() => (messages[channel.id] ?? []).flatMap((m) => m.attachments.map((a) => a.id)).join(","), [messages, channel.id]);

  const query = useRef(0);
  useEffect(() => {
    let cancelled = false;
    const current = ++query.current;
    setError(null);
    api
      .channelMedia(channel.id, kind)
      .then((page) => {
        if (cancelled || current !== query.current) return;
        setItems(page);
        setHasMore(page.length >= CHANNEL_MEDIA_PAGE);
      })
      .catch((e: Error) => !cancelled && setError(e.message));
    return () => {
      cancelled = true;
    };
  }, [channel.id, kind, signature]);

  const loadMore = async () => {
    const last = items?.[items.length - 1];
    if (!last || loadingMore) return;
    setLoadingMore(true);
    const current = query.current;
    try {
      const page = await api.channelMedia(channel.id, kind, last.attachment.id);
      if (current !== query.current) return;
      setItems((prev) => [...(prev ?? []), ...page.filter((item) => !prev?.some((p) => p.attachment.id === item.attachment.id))]);
      setHasMore(page.length >= CHANNEL_MEDIA_PAGE);
    } catch (e) {
      if (current === query.current) setError((e as Error).message);
    } finally {
      setLoadingMore(false);
    }
  };

  const tab = TABS.find((t) => t.kind === kind)!;
  return (
    <div className="media-panel" data-testid="media-panel">
      <div className="media-tabs" role="tablist" aria-label="Tipo de arquivo">
        {TABS.map((t) => (
          <button key={t.kind} role="tab" id={`media-tab-${t.kind}`} aria-selected={kind === t.kind} aria-controls="media-panel-list" className={`media-tab ${kind === t.kind ? "selected" : ""}`} onClick={() => { setItems(null); setKind(t.kind); }} data-testid={`media-tab-${t.kind}`}>
            {t.label}
          </button>
        ))}
      </div>
      <div className="media-list" id="media-panel-list" role="tabpanel" aria-labelledby={`media-tab-${kind}`} aria-busy={items === null}>
        {error && <div className="search-empty" role="alert"><strong>Não consegui carregar.</strong><span>{error}</span></div>}
        {!error && items === null && (
          <div className="media-grid" aria-hidden="true">{Array.from({ length: 9 }, (_, i) => <span key={i} className="skeleton media-skeleton" />)}</div>
        )}
        {!error && items?.length === 0 && (
          <div className="search-empty" data-testid="media-empty">
            <strong>Nada por aqui.</strong>
            <span>{tab.empty}</span>
          </div>
        )}
        {items && items.length > 0 && byMonth(items).map((group) => {
          const visual = group.items.filter((item) => attachmentMediaKind(item.attachment.mime) !== "file" && !item.attachment.mime.startsWith("audio/"));
          const files = group.items.filter((item) => !visual.includes(item));
          return (
            <section key={group.label} className="media-group" aria-label={group.label}>
              <h3>{group.label}</h3>
              {visual.length > 0 && <div className="media-grid">{visual.map((item) => <MediaTile key={item.attachment.id} item={item} onOpen={setLightbox} />)}</div>}
              {files.length > 0 && <div className="media-files">{files.map((item) => <FileRow key={item.attachment.id} item={item} />)}</div>}
            </section>
          );
        })}
        {hasMore && items && items.length > 0 && (
          <button className="btn media-more" onClick={() => void loadMore()} disabled={loadingMore} data-testid="media-more">{loadingMore ? "Carregando…" : "Carregar mais"}</button>
        )}
      </div>
      {lightbox && <Lightbox attachment={lightbox} onClose={() => setLightbox(null)} />}
    </div>
  );
};
