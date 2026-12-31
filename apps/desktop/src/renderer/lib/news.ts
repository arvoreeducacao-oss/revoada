import { NEWS_SEEN_MAX, type NewsEdition, type NewsEntry, type NewsPage } from "@parrot/shared";
import { http, storage } from "./api";
import { getState, setState, type NewsState } from "./store";

export const NEWS_VIEW = "noticias";

const SEEN_FLUSH_MS = 400;
const SAO_PAULO_DAY = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo", year: "numeric", month: "2-digit", day: "2-digit" });

export const saoPauloDay = (date = new Date()) => SAO_PAULO_DAY.format(date);

export const dayBefore = (day: string) => new Date(Date.parse(`${day}T12:00:00Z`) - 86_400_000).toISOString().slice(0, 10);

export const todaysEdition = (news: NewsState) => news.editions.find((edition) => edition.day === saoPauloDay()) ?? null;

export const todaysHighlights = (news: NewsState) => todaysEdition(news)?.items.filter((item) => item.highlight) ?? [];

export const unseenHighlights = (news: NewsState) => todaysHighlights(news).filter((item) => !news.seen[item.id]);

export const newsEntryById = (news: NewsState, id: string): NewsEntry | undefined => {
  for (const edition of news.editions) {
    const found = edition.items.find((item) => item.id === id);
    if (found) return found;
  }
  return undefined;
};

const patchNews = (patch: Partial<NewsState> | ((prev: NewsState) => Partial<NewsState>)) =>
  setState((prev) => ({ news: { ...prev.news, ...(typeof patch === "function" ? patch(prev.news) : patch) } }));

const withSeen = (seen: Record<string, true>, ids: string[]) => {
  const next = { ...seen };
  for (const id of ids) next[id] = true;
  return next;
};

const mergeEditions = (current: NewsEdition[], incoming: NewsEdition[]) => {
  const byDay = new Map(current.map((edition) => [edition.day, edition]));
  for (const edition of incoming) byDay.set(edition.day, edition);
  return [...byDay.values()].sort((a, b) => (a.day < b.day ? 1 : a.day > b.day ? -1 : 0));
};

let loading: Promise<void> | null = null;

export const loadNews = () => {
  if (loading) return loading;
  patchNews({ loading: true, error: null });
  loading = http<NewsPage>("/news")
    .then((page) => {
      setState((prev) => ({
        newsChannelId: page.channelId ?? prev.newsChannelId,
        news: { ...prev.news, editions: mergeEditions(prev.news.editions, page.editions), seen: withSeen(prev.news.seen, page.seen), hasMore: page.hasMore, loaded: true, loading: false, error: null },
      }));
    })
    .catch((error: Error) => patchNews({ loading: false, error: error.message }))
    .finally(() => {
      loading = null;
    });
  return loading;
};

export const loadOlderNews = async () => {
  const { news } = getState();
  const oldest = news.editions[news.editions.length - 1];
  if (!oldest || news.loading) return;
  patchNews({ loading: true, error: null });
  try {
    const page = await http<NewsPage>(`/news?before=${encodeURIComponent(oldest.day)}`);
    patchNews((prev) => ({ editions: mergeEditions(prev.editions, page.editions), seen: withSeen(prev.seen, page.seen), hasMore: page.hasMore, loading: false }));
  } catch (error) {
    patchNews({ loading: false, error: (error as Error).message });
  }
};

let pendingSeen = new Set<string>();
let flushTimer: ReturnType<typeof setTimeout> | null = null;

const flushSeen = () => {
  flushTimer = null;
  const ids = [...pendingSeen];
  pendingSeen = new Set();
  for (let start = 0; start < ids.length; start += NEWS_SEEN_MAX) {
    const chunk = ids.slice(start, start + NEWS_SEEN_MAX);
    http("/news/seen", { method: "POST", body: { ids: chunk } }).catch(() => {
      for (const id of chunk) pendingSeen.add(id);
      if (!flushTimer) flushTimer = setTimeout(flushSeen, SEEN_FLUSH_MS * 10);
    });
  }
};

export const markNewsSeen = (ids: string[]) => {
  const { seen } = getState().news;
  const fresh = ids.filter((id) => !seen[id]);
  if (fresh.length === 0) return;
  patchNews((prev) => ({ seen: withSeen(prev.seen, fresh) }));
  for (const id of fresh) pendingSeen.add(id);
  if (!flushTimer) flushTimer = setTimeout(flushSeen, SEEN_FLUSH_MS);
};

export const markAllNewsSeen = () => markNewsSeen(getState().news.editions.flatMap((edition) => edition.items.map((item) => item.id)));

export const applyNewsEdition = (edition: NewsEdition) => patchNews((prev) => ({ editions: mergeEditions(prev.editions, [edition]) }));

export const applyNewsSeen = (ids: string[]) => patchNews((prev) => ({ seen: withSeen(prev.seen, ids) }));

export const openStories = (ids: string[]) => {
  if (ids.length === 0) return;
  patchNews({ stories: { ids, index: 0 } });
};

export const moveStory = (delta: number) =>
  patchNews((prev) => (prev.stories ? { stories: { ...prev.stories, index: Math.min(prev.stories.ids.length, Math.max(0, prev.stories.index + delta)) } } : {}));

export const closeStories = () => patchNews({ stories: null });

export const openNews = async () => {
  setState({ activeChannelId: NEWS_VIEW });
  storage.saveChannel(NEWS_VIEW, "Notícias");
  if (!getState().news.loaded) await loadNews();
  const unseen = unseenHighlights(getState().news);
  if (getState().activeChannelId === NEWS_VIEW && unseen.length > 0) openStories(unseen.map((item) => item.id));
};
