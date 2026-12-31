import { useEffect, useRef, useState } from "react";
import { BookOpen, Cpu, Globe, RocketLaunch, ShieldCheck, Sparkle, type Icon as PhosphorIcon } from "@phosphor-icons/react";
import { newsToneOf, newsTopicOf, type NewsEdition, type NewsEntry, type NewsIcon } from "@parrot/shared";
import { useAppState } from "../lib/store";
import { closeStories, dayBefore, loadNews, loadOlderNews, markAllNewsSeen, markNewsSeen, moveStory, newsEntryById, openStories, saoPauloDay, todaysEdition, todaysHighlights } from "../lib/news";
import { Emoji } from "../lib/twemoji";
import { Icon } from "./Icon";

const TOPIC_ICONS: Record<NewsIcon, PhosphorIcon> = { spark: Sparkle, chip: Cpu, shield: ShieldCheck, launch: RocketLaunch, globe: Globe, book: BookOpen };

const openItem = (item: NewsEntry) => {
  markNewsSeen([item.id]);
  if (item.url) window.parrot.openExternal(item.url);
};

const NewsThumb = ({ item, variant }: { item: NewsEntry; variant: "row" | "story" }) => {
  const { newsTopics } = useAppState();
  const [broken, setBroken] = useState(false);
  const TopicIcon = TOPIC_ICONS[newsTopicOf(newsTopics, item.topic).icon];
  const showImage = item.imageUrl && !broken;
  return (
    <span className={`news-thumb ${variant} tone-${newsToneOf(newsTopics, item.topic)}`} aria-hidden="true">
      {showImage ? <img src={item.imageUrl!} alt="" loading="lazy" referrerPolicy="no-referrer" onError={() => setBroken(true)} /> : <TopicIcon weight="bold" className="news-thumb-icon" />}
    </span>
  );
};

const NewsMeta = ({ item }: { item: NewsEntry }) => {
  const { newsTopics } = useAppState();
  return (
    <span className="news-meta">
      <span className={`news-topic tone-${newsToneOf(newsTopics, item.topic)}`}>{newsTopicOf(newsTopics, item.topic).label}</span>
      {item.source && <span className="news-source">· {item.source}</span>}
    </span>
  );
};

const NewsRow = ({ item, seen }: { item: NewsEntry; seen: boolean }) => (
  <li>
    <button className={`news-row ${seen ? "seen" : "unseen"}`} onClick={() => openItem(item)} title={item.url ? "Abrir a matéria no navegador" : undefined} data-testid={`news-item-${item.id}`} data-seen={seen ? "1" : "0"}>
      {!seen && <span className="news-dot" aria-hidden="true" />}
      <NewsThumb item={item} variant="row" />
      <span className="news-row-text">
        <span className="news-row-meta">
          <NewsMeta item={item} />
          {item.highlight && <span className="news-tag">Destaque</span>}
          {!seen && <span className="sr-only">, não lida</span>}
        </span>
        <strong className="news-headline">{item.headline}</strong>
        {item.summary && <span className="news-summary">{item.summary}</span>}
      </span>
    </button>
  </li>
);

const capitalized = (text: string) => (text ? text[0]!.toUpperCase() + text.slice(1) : text);

const dayTitle = (edition: NewsEdition) => {
  const today = saoPauloDay();
  if (edition.day === today) return "Hoje";
  if (edition.day === dayBefore(today)) return "Ontem";
  return capitalized(edition.date) || edition.day;
};

const countLabel = (count: number) => `${count} ${count === 1 ? "notícia" : "notícias"}`;

const NewsStories = () => {
  const { news } = useAppState();
  const ref = useRef<HTMLDivElement>(null);
  const stories = news.stories;
  const items = (stories?.ids ?? []).map((id) => newsEntryById(news, id)).filter((item): item is NewsEntry => Boolean(item));
  const index = Math.min(stories?.index ?? 0, items.length);
  const current = items[index] ?? null;
  const done = index >= items.length;
  const today = todaysEdition(news);
  const others = today ? today.items.filter((item) => !item.highlight).length : 0;
  const seenTotal = Math.max(items.length, todaysHighlights(news).length);

  useEffect(() => {
    if (current) markNewsSeen([current.id]);
  }, [current?.id]);

  useEffect(() => {
    ref.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        closeStories();
      } else if (e.key === "ArrowRight") {
        e.preventDefault();
        moveStory(1);
      } else if (e.key === "ArrowLeft") {
        e.preventDefault();
        moveStory(-1);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  if (!stories) return null;

  return (
    <div ref={ref} className="news-stories" role="dialog" aria-modal="true" aria-label="Destaques de hoje" tabIndex={-1} data-testid="news-stories">
      <div className="news-stories-top">
        <span data-testid="news-stories-count">{done ? "Destaques de hoje" : `Destaques de hoje · ${index + 1} de ${items.length}`}</span>
        <button className="news-stories-close" onClick={closeStories} aria-label="Fechar os destaques" title="Fechar (Esc)" data-testid="news-stories-close"><Icon name="close" size={18} /></button>
      </div>
      {!done && (
        <>
          <button className="news-stories-arrow prev" onClick={() => moveStory(-1)} disabled={index === 0} aria-label="Destaque anterior" title="Anterior (←)"><Icon name="arrowLeft" size={18} /></button>
          <button className="news-stories-arrow next" onClick={() => moveStory(1)} aria-label="Próximo destaque" title="Próximo (→)" data-testid="news-stories-next"><Icon name="arrowRight" size={18} /></button>
        </>
      )}
      <div className="news-stories-stack">
        {done ? (
          <div className="news-story news-story-end" data-testid="news-stories-end">
            <div className="news-bars" aria-hidden="true">{items.map((item) => <i key={item.id} className="done" />)}</div>
            <Emoji emoji="✅" className="news-end-emoji" />
            <h3>Você está em dia</h3>
            <p>{`Você viu ${seenTotal === 1 ? "o destaque" : `os ${seenTotal} destaques`} de hoje.`} {others > 0 ? `A lista tem mais ${countLabel(others)}.` : "A próxima edição sai amanhã de manhã."}</p>
            <button className="btn primary" onClick={closeStories} data-testid="news-stories-all">Ver todas as notícias</button>
          </div>
        ) : (
          current && (
            <article className="news-story" key={current.id} data-testid={`news-story-${current.id}`}>
              <div className="news-bars" aria-hidden="true">{items.map((item, position) => <i key={item.id} className={position <= index ? "done" : ""} />)}</div>
              <NewsThumb item={current} variant="story" />
              <div className="news-story-body">
                <NewsMeta item={current} />
                <h3 className="news-story-headline">{current.headline}</h3>
                {current.summary && <p className="news-story-summary">{current.summary}</p>}
                {current.take && <p className="news-story-take"><strong>Por que importa:</strong> {current.take}</p>}
                {current.url && <button className="btn small-btn news-story-open" onClick={() => openItem(current)} data-testid="news-story-open">Abrir a matéria</button>}
              </div>
            </article>
          )
        )}
        {!done && <button className="btn news-stories-all" onClick={closeStories} data-testid="news-stories-all">Ver todas as notícias</button>}
      </div>
    </div>
  );
};

export const NewsPage = () => {
  const { news, newsTopics } = useAppState();
  const [topic, setTopic] = useState("all");

  useEffect(() => {
    if (!news.loaded && !news.loading) void loadNews();
    return () => closeStories();
  }, []);

  const highlights = todaysHighlights(news);
  const seenHighlights = highlights.filter((item) => news.seen[item.id]).length;
  const all = news.editions.flatMap((edition) => edition.items);
  const unread = all.filter((item) => !news.seen[item.id]).length;
  const tabs = [{ id: "all", label: "Tudo", count: all.length }, ...newsTopics.map(({ id, label }) => ({ id, label, count: all.filter((item) => item.topic === id).length }))];
  const visible = news.editions.map((edition) => ({ edition, items: edition.items.filter((item) => topic === "all" || item.topic === topic) })).filter((group) => group.items.length > 0);

  return (
    <div className="news-page" data-testid="news-page">
      <div className="news-scroll">
        <div className="news-inner">
          {highlights.length > 0 && (
            <div className="news-highlights" data-testid="news-highlights">
              <span className="news-highlights-thumbs" aria-hidden="true">{highlights.slice(0, 3).map((item) => <NewsThumb key={item.id} item={item} variant="row" />)}</span>
              <span className="news-highlights-text">
                <strong>Destaques de hoje</strong>
                <span>{seenHighlights === highlights.length ? `Você viu ${highlights.length === 1 ? "o destaque" : `os ${highlights.length}`}` : `Faltam ${highlights.length - seenHighlights} de ${highlights.length}`}</span>
              </span>
              <button className="btn small-btn" onClick={() => openStories((seenHighlights === highlights.length ? highlights : highlights.filter((item) => !news.seen[item.id])).map((item) => item.id))} data-testid="news-highlights-open">
                <Icon name="play" size={14} />
                {seenHighlights === highlights.length ? "Rever" : "Ver destaques"}
              </button>
            </div>
          )}
          <div className="news-toolbar">
            <div className="news-tabs" role="tablist" aria-label="Temas">
              {tabs.map((tab) => (
                <button key={tab.id} role="tab" aria-selected={topic === tab.id} className={`news-tab ${topic === tab.id ? "on" : ""}`} onClick={() => setTopic(tab.id)} data-testid={`news-tab-${tab.id}`}>
                  {tab.label}<span className="news-tab-count">{tab.count}</span>
                </button>
              ))}
            </div>
            <button className="btn small-btn" onClick={markAllNewsSeen} disabled={unread === 0} data-testid="news-mark-all">Marcar tudo como lido</button>
          </div>
          {visible.map(({ edition, items }) => (
            <section key={edition.day} className="news-day" data-testid={`news-day-${edition.day}`}>
              <h2 className="news-day-title">{dayTitle(edition)}<span>{countLabel(items.length)}</span></h2>
              <ul className="news-list">{items.map((item) => <NewsRow key={item.id} item={item} seen={Boolean(news.seen[item.id])} />)}</ul>
            </section>
          ))}
          {news.loaded && news.editions.length === 0 && <p className="news-empty">As notícias saem todo dia às 6h. Volte daqui a pouco.</p>}
          {news.loaded && news.editions.length > 0 && visible.length === 0 && <p className="news-empty">Nenhuma notícia deste tema nos dias carregados.</p>}
          {!news.loaded && news.loading && <p className="news-empty">Carregando as notícias…</p>}
          {news.error && <p className="error" role="alert">Não deu pra carregar as notícias: {news.error}</p>}
          {news.hasMore && <button className="btn news-more" onClick={() => void loadOlderNews()} disabled={news.loading} data-testid="news-more">{news.loading ? "Carregando…" : "Ver dias anteriores"}</button>}
        </div>
      </div>
      {news.stories && <NewsStories />}
    </div>
  );
};
