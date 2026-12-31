import { mkdirSync } from "node:fs";
import { join } from "node:path";
import type { FastifyBaseLogger, FastifyInstance } from "fastify";
import sharp from "sharp";
import { CARD_MAX_NEWS_ITEMS, NEWS_PAGE_DAYS, NEWS_SEEN_MAX, isNewsDay, isNewsEntryId, newsCardText, newsEntryId, sanitizeCard, sanitizeNewsItem, type NewsEdition, type NewsItem, type NewsPage, type User } from "@parrot/shared";
import { requireUser } from "./auth.js";
import { config } from "./config.js";
import { newsLog, users, type NewsRun, type NewsSent } from "./db.js";
import { FEED_MAX_BYTES, cleanUrl, inWindow, markdownText, parseFeed, sourceOf, tabNewsEntries, urlKey, type FeedEntry, type NewsFeed } from "./news-feeds.js";
import { newsChannel } from "./news-channel.js";
import { sendNewsPage, wantsNewsPage } from "./news-page.js";
import { newsProblem, newsSetup, newsTopics } from "./news-current.js";
import { deliverEditionToSlack, postSlackMessage, slackDue, slackEnabled } from "./news-slack.js";
import type { NewsSetup } from "./news-setup.js";
import { slackNewsMessage } from "./news-slack-message.js";
import { broadcast, sendToUser } from "./realtime.js";

const TICK_MS = 30_000;
const RETRY_AFTER_MS = 15 * 60_000;
const MAX_ATTEMPTS = 3;
const FEED_TIMEOUT_MS = 15_000;
const MODEL_TIMEOUT_MS = 360_000;
const MODEL_MAX_TOKENS = 32_000;
const CANDIDATE_MAX_AGE_MS = 36 * 3_600_000;
const CANDIDATES_PER_FEED = 15;
const CANDIDATES_MAX = 220;
const HISTORY_DAYS = 10;
const MAX_STORIES = 6;
const MAX_LAUNCHES = 3;
const MORE_PER_TOPIC = 6;
const MORE_LAUNCHES = 5;
const FEED_HEADERS = { "user-agent": "Mozilla/5.0 (compatible; RSSReader/1.0)", accept: "application/rss+xml, application/atom+xml, application/xml;q=0.9, text/xml;q=0.9, */*;q=0.5" };

const AVATAR_SVG = `<svg xmlns="http://www.w3.org/2000/svg" width="256" height="256" viewBox="0 0 256 256">
  <defs><linearGradient id="bg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#ffb347"/><stop offset="1" stop-color="#ff5f6d"/></linearGradient></defs>
  <rect width="256" height="256" fill="url(#bg)"/>
  <rect x="150" y="84" width="46" height="104" rx="10" fill="#ffffff" opacity=".72"/>
  <rect x="60" y="64" width="112" height="128" rx="14" fill="#ffffff"/>
  <rect x="76" y="80" width="80" height="16" rx="5" fill="#ff5f6d"/>
  <rect x="76" y="106" width="34" height="34" rx="6" fill="#ffb347"/>
  <rect x="118" y="108" width="38" height="8" rx="4" fill="#c4c7ce"/>
  <rect x="118" y="122" width="38" height="8" rx="4" fill="#c4c7ce"/>
  <rect x="76" y="150" width="80" height="8" rx="4" fill="#c4c7ce"/>
  <rect x="76" y="164" width="58" height="8" rx="4" fill="#c4c7ce"/>
</svg>`;

interface Candidate {
  id: string;
  key: string;
  url: string;
  title: string;
  summary: string;
  source: string;
  topic: string;
  publishedAt: number;
  imageUrl: string | null;
}

interface DigestItem {
  id: string;
  also: string[];
  topic: string;
  highlight: boolean;
  headline: string;
  summary: string;
  take: string;
}

export type EditionResult = { status: "posted"; messageId: string; items: number } | { status: "empty"; reason: string };

const SAO_PAULO_PARTS = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
const SAO_PAULO_LABEL = new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Sao_Paulo", weekday: "long", day: "numeric", month: "long" });

export const saoPauloNow = (date = new Date()) => {
  const parts = Object.fromEntries(SAO_PAULO_PARTS.formatToParts(date).map((part) => [part.type, part.value]));
  return { day: `${parts.year}-${parts.month}-${parts.day}`, time: `${parts.hour}:${parts.minute}`, hour: Number(parts.hour) };
};

const dateLabel = (date: Date) => SAO_PAULO_LABEL.format(date).replace("-feira", "");

const daysBefore = (day: string, days: number) => new Date(Date.parse(`${day}T12:00:00Z`) - days * 86_400_000).toISOString().slice(0, 10);

const hoursAgo = (timestamp: number) => `${Math.max(0, Math.round((Date.now() - timestamp) / 3_600_000))}h`;

const readLimited = async (response: Response, maxBytes: number) => {
  if (!response.body) return "";
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  while (size < maxBytes) {
    const { done, value } = await reader.read();
    if (done) break;
    chunks.push(value);
    size += value.byteLength;
  }
  if (size >= maxBytes) await reader.cancel().catch(() => undefined);
  return new TextDecoder().decode(Buffer.concat(chunks).subarray(0, maxBytes));
};

const download = async (url: string) => {
  const response = await fetch(url, { headers: FEED_HEADERS, signal: AbortSignal.timeout(FEED_TIMEOUT_MS) });
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  return readLimited(response, FEED_MAX_BYTES);
};

const fetchTabNews = async (feed: NewsFeed): Promise<FeedEntry[]> => {
  const now = Date.now();
  const recent = tabNewsEntries(JSON.parse(await download(feed.url)))
    .filter((entry) => now - entry.publishedAt <= CANDIDATE_MAX_AGE_MS)
    .slice(0, CANDIDATES_PER_FEED);
  return Promise.all(
    recent.map(async (entry) => {
      const path = `${encodeURIComponent(entry.owner)}/${encodeURIComponent(entry.slug)}`;
      const detail = await download(`https://www.tabnews.com.br/api/v1/contents/${path}`).then((body) => JSON.parse(body) as { body?: unknown }).catch(() => null);
      return { title: entry.title, url: `https://www.tabnews.com.br/${path}`, summary: markdownText(typeof detail?.body === "string" ? detail.body : ""), publishedAt: entry.publishedAt, imageUrl: null };
    }),
  );
};

const fetchFeed = async (feed: NewsFeed) => (feed.format === "tabnews" ? fetchTabNews(feed) : parseFeed(await download(feed.url)));

const collectCandidates = async (feeds: NewsFeed[], log: FastifyBaseLogger) => {
  const results = await Promise.allSettled(feeds.map(fetchFeed));
  const now = Date.now();
  const seen = new Set<string>();
  const fresh: Omit<Candidate, "id">[] = [];
  let failed = 0;
  results.forEach((result, index) => {
    const feed = feeds[index]!;
    if (result.status === "rejected") {
      failed++;
      log.warn({ feed: feed.url, err: String(result.reason) }, "notícias: feed falhou");
      return;
    }
    const recent = result.value
      .filter((entry) => inWindow(feed, entry.publishedAt, now, CANDIDATE_MAX_AGE_MS))
      .sort((a, b) => b.publishedAt - a.publishedAt)
      .slice(0, feed.maxItems ?? CANDIDATES_PER_FEED);
    for (const entry of recent) {
      let key: string;
      let url: string;
      try {
        key = urlKey(entry.url);
        url = cleanUrl(entry.url);
      } catch {
        continue;
      }
      if (seen.has(key)) continue;
      seen.add(key);
      fresh.push({ key, url, title: entry.title, summary: entry.summary, source: sourceOf(feed, url), topic: feed.topic, publishedAt: entry.publishedAt, imageUrl: entry.imageUrl });
    }
  });
  if (failed === feeds.length) throw new Error("nenhum feed respondeu");
  const sent = newsLog.sentKeys(fresh.map((candidate) => candidate.key));
  const candidates = fresh
    .filter((candidate) => !sent.has(candidate.key))
    .sort((a, b) => b.publishedAt - a.publishedAt)
    .slice(0, CANDIDATES_MAX)
    .map((candidate, index): Candidate => ({ ...candidate, id: `c${index + 1}` }));
  log.info({ feeds: feeds.length, failed, fresh: fresh.length, alreadySent: sent.size, candidates: candidates.length }, "notícias: candidatas coletadas");
  return candidates;
};

const userPrompt = (day: string, now: Date, candidates: Candidate[]) => {
  const history = newsLog.recentHeadlines(daysBefore(day, HISTORY_DAYS));
  const historyLines = history.length === 0 ? "- nothing yet" : history.map((row) => `- [${row.topic}] ${row.headline} (${row.day})`).join("\n");
  const candidateLines = candidates
    .map((candidate) => [`${candidate.id} · ${candidate.source} · ${candidate.topic} · ${hoursAgo(candidate.publishedAt)} ago`, `Title: ${candidate.title}`, candidate.summary ? `Summary: ${candidate.summary}` : ""].filter(Boolean).join("\n"))
    .join("\n\n");
  return `Today is ${dateLabel(now)} (${day}), São Paulo time.\n\nAlready posted in the last ${HISTORY_DAYS} days (do not repeat):\n${historyLines}\n\nCandidates (id · source · topic hint · age):\n\n${candidateLines}`;
};

const digestSchema = (topics: string[]) => ({
  type: "object",
  additionalProperties: false,
  required: ["intro", "items"],
  properties: {
    intro: { type: "string" },
    items: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        required: ["id", "also", "topic", "highlight", "headline", "summary", "take"],
        properties: {
          id: { type: "string" },
          also: { type: "array", items: { type: "string" } },
          topic: { type: "string", enum: topics },
          highlight: { type: "boolean" },
          headline: { type: "string" },
          summary: { type: "string" },
          take: { type: "string" },
        },
      },
    },
  },
});

const askModel = async (setup: NewsSetup, user: string) => {
  const response = await fetch(`${config.news.gatewayUrl}/chat/completions`, {
    method: "POST",
    headers: { authorization: `Bearer ${config.news.apiKey}`, "content-type": "application/json" },
    body: JSON.stringify({
      model: config.news.model,
      max_tokens: MODEL_MAX_TOKENS,
      temperature: 0.6,
      response_format: { type: "json_schema", json_schema: { name: "news_digest", strict: true, schema: digestSchema(setup.topics.map((topic) => topic.id)) } },
      messages: [{ role: "system", content: setup.instructions }, { role: "user", content: user }],
    }),
    signal: AbortSignal.timeout(MODEL_TIMEOUT_MS),
  });
  const body = (await response.json().catch(() => null)) as { choices?: { message?: { content?: unknown }; finish_reason?: unknown }[]; usage?: unknown; error?: { message?: string } } | null;
  if (!response.ok) throw new Error(`gateway respondeu ${response.status}: ${body?.error?.message ?? "sem detalhe"}`);
  const choice = body?.choices?.[0];
  if (choice?.finish_reason === "length") throw new Error(`a IA estourou o limite de ${MODEL_MAX_TOKENS} tokens e a resposta veio cortada (${JSON.stringify(body?.usage ?? null)})`);
  const content = choice?.message?.content;
  if (typeof content !== "string") throw new Error("gateway respondeu sem texto");
  return { content, usage: body?.usage };
};

const MODEL_ATTEMPTS = 2;

const askDigest = async (setup: NewsSetup, user: string, log: FastifyBaseLogger) => {
  let lastError: Error | null = null;
  for (let attempt = 1; attempt <= MODEL_ATTEMPTS; attempt++) {
    try {
      const answer = await askModel(setup, user);
      return { digest: parseDigest(answer.content), usage: answer.usage };
    } catch (error) {
      lastError = error as Error;
      log.warn({ attempt, err: lastError.message }, "notícias: resposta da IA não serviu");
    }
  }
  throw lastError ?? new Error("a IA não respondeu");
};

const text = (value: unknown) => (typeof value === "string" ? value.trim() : "");

export const parseDigest = (raw: string): { intro: string; items: DigestItem[] } => {
  const start = raw.indexOf("{");
  const end = raw.lastIndexOf("}");
  if (start < 0 || end <= start) throw new Error("a IA não devolveu JSON");
  const parsed = JSON.parse(raw.slice(start, end + 1)) as { intro?: unknown; items?: unknown };
  const items = (Array.isArray(parsed.items) ? parsed.items : []).map((value): DigestItem => {
    const item = (value && typeof value === "object" ? value : {}) as Record<string, unknown>;
    return { id: text(item.id), also: Array.isArray(item.also) ? item.also.map(text).filter(Boolean) : [], topic: text(item.topic), highlight: item.highlight === true, headline: text(item.headline), summary: text(item.summary), take: text(item.take) };
  });
  return { intro: text(parsed.intro), items };
};

let bot: User | null = null;

const newsBot = async (setup: NewsSetup) => {
  if (bot) return bot;
  let user = users.upsertBot(setup.bot.name, setup.bot.handle);
  if (!user.avatarUrl) {
    mkdirSync(config.avatarsDir, { recursive: true });
    const file = `${user.id}-${setup.bot.handle}.webp`;
    await sharp(Buffer.from(AVATAR_SVG)).webp({ quality: 90 }).toFile(join(config.avatarsDir, file));
    user = users.updateProfile(user.id, { avatarUrl: `${config.publicUrl}/avatars/${file}` }) ?? user;
    broadcast({ type: "user", user });
  }
  bot = user;
  return user;
};

let running = false;

const runEdition = async (setup: NewsSetup, day: string, log: FastifyBaseLogger): Promise<EditionResult> => {
  const channel = newsChannel();
  if (!channel) throw new Error(`o canal #${config.news.channel} não existe`);
  running = true;
  try {
    newsLog.begin(day);
    const now = new Date();
    const candidates = await collectCandidates(setup.feeds, log);
    if (candidates.length === 0) {
      newsLog.finish(day, "empty", "nenhuma notícia nova nos feeds");
      return { status: "empty", reason: "nenhuma notícia nova nos feeds" };
    }
    const answer = await askDigest(setup, userPrompt(day, now, candidates), log);
    const digest = answer.digest;
    const byId = new Map(candidates.map((candidate) => [candidate.id, candidate]));
    const used = new Set<string>();
    const highlights: NewsItem[] = [];
    const more: NewsItem[] = [];
    const sent: NewsSent[] = [];
    const launches = new Set(setup.topics.filter((topic) => topic.launches).map((topic) => topic.id));
    const news = new Set(setup.topics.filter((topic) => !topic.launches).map((topic) => topic.id));
    const highlightLimits: Record<"news" | "launch", number> = { news: MAX_STORIES, launch: MAX_LAUNCHES };
    const moreLimits = new Map(setup.topics.map((topic) => [topic.id, topic.launches ? MORE_LAUNCHES : MORE_PER_TOPIC]));
    for (const item of digest.items) {
      const candidate = byId.get(item.id);
      if (!candidate || used.has(candidate.id) || !item.headline) continue;
      const topic = launches.has(candidate.topic) || !news.has(item.topic) ? candidate.topic : item.topic;
      const kind = launches.has(topic) ? "launch" : "news";
      const room = moreLimits.get(topic) ?? 0;
      const highlight = item.highlight && highlightLimits[kind] > 0 && highlights.length < CARD_MAX_NEWS_ITEMS;
      if (highlight) highlightLimits[kind]--;
      else if (room > 0) moreLimits.set(topic, room - 1);
      else continue;
      for (const id of [candidate.id, ...item.also]) used.add(id);
      const entry: NewsItem = { topic, headline: item.headline, summary: item.summary, take: highlight && kind === "news" ? item.take : "", url: candidate.url, source: candidate.source, imageUrl: candidate.imageUrl };
      (highlight ? highlights : more).push(entry);
      for (const id of [candidate.id, ...item.also]) {
        const covered = byId.get(id);
        if (covered) sent.push({ key: covered.key, headline: item.headline, topic });
      }
    }
    if (highlights.length === 0) {
      const promoted = more.filter((item) => !launches.has(item.topic)).slice(0, MAX_STORIES);
      highlights.push(...promoted);
      more.splice(0, more.length, ...more.filter((item) => !promoted.includes(item)));
    }
    log.info({ highlights: highlights.length, more: more.length, usage: answer.usage }, "notícias: edição montada");
    const card = highlights.length === 0 ? null : sanitizeCard({ kind: "news", title: `${setup.bot.name} das ${saoPauloNow(now).hour}h`, date: dateLabel(now), intro: digest.intro, items: highlights, actions: [] });
    if (!card || card.kind !== "news") {
      newsLog.finish(day, "empty", "a IA não achou nada que valesse");
      return { status: "empty", reason: "a IA não achou nada que valesse" };
    }
    const ordered = [...highlights.map((item) => ({ item, highlight: true })), ...setup.topics.flatMap((topic) => more.filter((item) => item.topic === topic.id).map((item) => ({ item, highlight: false })))];
    const entries = ordered.flatMap(({ item, highlight }) => {
      const clean = sanitizeNewsItem(item);
      return clean ? [{ clean, highlight }] : [];
    });
    const edition: NewsEdition = { day, title: card.title, date: card.date, intro: card.intro, items: entries.map(({ clean, highlight }, index) => ({ ...clean, id: newsEntryId(day, index), highlight })) };
    const message = newsLog.post({ day, channelId: channel.id, author: await newsBot(setup), content: newsCardText(card, setup.topics), card, sent, edition });
    broadcast({ type: "message", message });
    broadcast({ type: "newsEdition", edition });
    return { status: "posted", messageId: message.id, items: edition.items.length };
  } catch (error) {
    newsLog.finish(day, "failed", (error as Error).message);
    throw error;
  } finally {
    running = false;
  }
};

const isDone = (run: NewsRun | undefined) => run?.status === "posted" || run?.status === "empty";

const runEditionIfDue = async (setup: NewsSetup, day: string, log: FastifyBaseLogger) => {
  const run = newsLog.run(day);
  if (isDone(run) || (run && run.attempts >= MAX_ATTEMPTS)) return;
  if (run && Date.now() - Date.parse(run.updatedAt) < RETRY_AFTER_MS) return;
  if (!newsChannel()) return;
  try {
    const result = await runEdition(setup, day, log);
    log.info({ day, ...result }, "notícias: edição do dia");
  } catch (error) {
    log.error({ day, err: (error as Error).message }, "notícias: edição falhou");
  }
};

let delivering = false;

const deliverSlackIfDue = async (day: string, log: FastifyBaseLogger) => {
  if (delivering || !slackEnabled() || !slackDue(newsLog.run(day))) return;
  delivering = true;
  try {
    await deliverEditionToSlack(day, log);
  } catch (error) {
    log.error({ day, err: (error as Error).message }, "notícias: envio ao Slack falhou");
  } finally {
    delivering = false;
  }
};

const tick = async (log: FastifyBaseLogger) => {
  const setup = newsSetup();
  if (running || !setup || !config.news.apiKey) return;
  const now = saoPauloNow();
  if (now.time < config.news.from || now.time >= config.news.until) return;
  await runEditionIfDue(setup, now.day, log);
  await deliverSlackIfDue(now.day, log);
};

export const startNews = (app: FastifyInstance) => {
  const restored = newsLog.backfillEditions();
  if (restored > 0) app.log.info({ restored }, "notícias: edições antigas copiadas pra página");

  app.get("/news", async (req, reply) => {
    reply.header("vary", "accept, authorization");
    if (wantsNewsPage(req)) return sendNewsPage(req, reply, saoPauloNow().day);
    const user = requireUser(req, reply);
    if (!user) return;
    const before = (req.query as { before?: unknown }).before;
    const page = newsLog.editions(isNewsDay(before) ? before : null, NEWS_PAGE_DAYS);
    const ids = page.editions.flatMap((edition) => edition.items.map((item) => item.id));
    const result: NewsPage = { channelId: newsChannel()?.id ?? null, editions: page.editions, seen: newsLog.seenAmong(user.id, ids), hasMore: page.hasMore };
    return result;
  });

  app.post("/news/seen", async (req, reply) => {
    const user = requireUser(req, reply);
    if (!user) return;
    const raw = (req.body as { ids?: unknown } | null)?.ids;
    const ids = newsLog.existingItemIds([...new Set(Array.isArray(raw) ? raw.filter(isNewsEntryId) : [])].slice(0, NEWS_SEEN_MAX));
    if (ids.length === 0) return reply.code(400).send({ error: "nenhuma notícia válida" });
    newsLog.markSeen(user.id, ids);
    sendToUser(user.id, { type: "newsSeen", ids });
    return { seen: ids.length };
  });

  const setup = newsSetup();
  if (!config.news.apiKey || !setup) {
    app.log.warn(`notícias: ${newsProblem() ?? "AI_GATEWAY_API_KEY vazio"}, a edição do dia fica desligada`);
  } else {
    newsBot(setup).catch((error) => app.log.error({ err: (error as Error).message }, "notícias: não consegui preparar o bot"));
    setInterval(() => void tick(app.log), TICK_MS);
  }

  app.get("/news/status", async (req, reply) => {
    if (!requireUser(req, reply)) return;
    const { day } = saoPauloNow();
    return { enabled: Boolean(config.news.apiKey && newsSetup()), channel: config.news.channel, from: config.news.from, until: config.news.until, model: config.news.model, running, slack: { enabled: slackEnabled(), channel: config.news.slackChannel || null, delivering }, today: newsLog.run(day) ?? null };
  });

  app.post("/news/slack", async (req, reply) => {
    const user = requireUser(req, reply);
    if (!user) return;
    if (!user.isAdmin) return reply.code(403).send({ error: "só admin manda a edição pro Slack" });
    if (!config.news.slackToken) return reply.code(503).send({ error: "o envio ao Slack está desligado neste servidor" });
    const body = (req.body ?? {}) as { day?: unknown; channel?: unknown };
    const day = isNewsDay(body.day) ? body.day : saoPauloNow().day;
    const preview = typeof body.channel === "string" && /^[CDGU][A-Z0-9]{6,}$/.test(body.channel) ? body.channel : null;
    if (body.channel !== undefined && !preview) return reply.code(400).send({ error: "canal do Slack inválido" });
    const edition = newsLog.edition(day);
    if (!edition) return reply.code(404).send({ error: `a edição de ${day} não existe` });
    if (delivering) return reply.code(409).send({ error: "o envio ao Slack já está em andamento" });
    delivering = true;
    try {
      if (preview) return { day, channel: preview, ts: await postSlackMessage(preview, slackNewsMessage(edition, config.publicUrl, newsTopics())) };
      if (!config.news.slackChannel) return reply.code(503).send({ error: "NEWS_SLACK_CHANNEL não está configurado" });
      if (newsLog.run(day)?.slack.ts) return reply.code(409).send({ error: "essa edição já foi pro Slack" });
      return { day, channel: config.news.slackChannel, ts: await deliverEditionToSlack(day, req.log) };
    } catch (error) {
      return reply.code(502).send({ error: (error as Error).message });
    } finally {
      delivering = false;
    }
  });

  app.post("/news/run", async (req, reply) => {
    if (!requireUser(req, reply)) return;
    const setup = newsSetup();
    if (!config.news.apiKey || !setup) return reply.code(503).send({ error: "as notícias estão desligadas neste servidor" });
    if (running) return reply.code(409).send({ error: "a edição já está sendo montada" });
    const { day } = saoPauloNow();
    if (isDone(newsLog.run(day))) return reply.code(409).send({ error: "a edição de hoje já saiu" });
    if (!newsChannel()) return reply.code(404).send({ error: `o canal #${config.news.channel} não existe` });
    try {
      return await runEdition(setup, day, req.log);
    } catch (error) {
      return reply.code(502).send({ error: (error as Error).message });
    }
  });
};
