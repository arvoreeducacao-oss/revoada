import { randomBytes } from "node:crypto";
import type { FastifyReply, FastifyRequest } from "fastify";
import { isNewsDay, newsToneOf, newsTopicOf, type NewsEdition, type NewsEntry, type NewsIcon, type NewsTopic } from "@parrot/shared";
import { bearerToken } from "./auth.js";
import { config } from "./config.js";
import { newsLog } from "./db.js";
import { newsTopics } from "./news-current.js";

const STRIP_DAYS = 14;
const SEARCH_QUERY_MAX = 80;
const SEARCH_TERMS_MAX = 6;
const SEARCH_TERM_MIN = 2;
const SEARCH_RESULTS_MAX = 60;
const WEEKDAYS = ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"];

const ICONS: Record<NewsIcon, string> = {
  spark: '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M12 2l1.8 6.2L20 10l-6.2 1.8L12 18l-1.8-6.2L4 10l6.2-1.8z"/><path d="M19 15l.9 2.1L22 18l-2.1.9L19 21l-.9-2.1L16 18l2.1-.9z"/></svg>',
  chip: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><rect x="6" y="6" width="12" height="12" rx="2"/><path d="M9 2v4M15 2v4M9 18v4M15 18v4M2 9h4M2 15h4M18 9h4M18 15h4"/></svg>',
  shield: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linejoin="round" aria-hidden="true"><path d="M12 3l8 3v6c0 4.5-3.4 8.2-8 9-4.6-.8-8-4.5-8-9V6z"/><path d="M9 12l2 2 4-4" stroke-linecap="round"/></svg>',
  launch: '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M12 4l9 16H3z"/></svg>',
  globe: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c3 3 3 15 0 18M12 3c-3 3-3 15 0 18"/></svg>',
  book: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linejoin="round" aria-hidden="true"><path d="M12 6c-2-1.6-5-2-8-2v14c3 0 6 .4 8 2 2-1.6 5-2 8-2V4c-3 0-6 .4-8 2zM12 6v14"/></svg>',
};
const BACK_ICON = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M15 18l-6-6 6-6"/></svg>';
const SEARCH_ICON = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="M20 20l-3.5-3.5"/></svg>';
const CLEAR_ICON = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg>';
const CALENDAR_ICON = '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><rect x="3" y="5" width="18" height="16" rx="3"/><path d="M3 10h18M8 3v4M16 3v4"/></svg>';

type NewsHit = { item: NewsEntry; edition: NewsEdition };
type NewsSearch = { total: number; counts: Map<string, number>; hits: NewsHit[] };
type PageView =
  | { kind: "edition"; edition: NewsEdition; topic: NewsTopic | null; latest: boolean }
  | { kind: "missing"; day: string }
  | { kind: "search"; query: string; terms: string[]; topic: NewsTopic | null; search: NewsSearch }
  | { kind: "none" };
type PageContext = { today: string; days: string[]; oldestDay: string | null; selectedDay: string | null; query: string };

const escapeHtml = (value: string) => value.replace(/[&<>"']/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[char] ?? char);
const fold = (value: string) => value.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
const safeUrl = (value: string | null | undefined) => (value && /^https:\/\/\S+$/.test(value) ? value : null);
const linkUrl = (value: string | null | undefined) => (value && /^https?:\/\/\S+$/.test(value) ? value : null);
const hostOf = (url: string | null) => {
  if (!url) return null;
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return null;
  }
};
const faviconOf = (url: string | null) => {
  const host = hostOf(url);
  return host ? `https://www.google.com/s2/favicons?domain=${encodeURIComponent(host)}&sz=64` : null;
};
const pageUrl = (params: Record<string, string | null | undefined>) => {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) if (value) search.set(key, value);
  const text = search.toString();
  return text ? `/news?${text}` : "/news";
};
const topicOf = (id: string) => newsTopicOf(newsTopics(), id);
const labelOf = (item: NewsEntry) => escapeHtml(topicOf(item.topic).label);
const pickTopic = (value: unknown): NewsTopic | null => newsTopics().find((topic) => topic.id === value) ?? null;
const shiftDay = (day: string, delta: number) => {
  const date = new Date(`${day}T12:00:00Z`);
  date.setUTCDate(date.getUTCDate() + delta);
  return date.toISOString().slice(0, 10);
};
const dayChipLabel = (day: string, today: string) => {
  if (day === today) return "Hoje";
  if (day === shiftDay(today, -1)) return "Ontem";
  return WEEKDAYS[new Date(`${day}T12:00:00Z`).getUTCDay()];
};
const relativeDayLabel = (edition: NewsEdition, today: string) => {
  const chip = dayChipLabel(edition.day, today);
  return chip === "Hoje" || chip === "Ontem" ? `${chip} · ${edition.date}` : edition.date;
};
const countLabel = (count: number, one: string, many: string) => (count === 0 ? `Nenhuma ${one}` : count === 1 ? `1 ${one}` : `${count} ${many}`);

const highlightTerms = (text: string, terms: string[]) => {
  const chars = [...text];
  const owners: number[] = [];
  let flat = "";
  chars.forEach((char, index) => {
    const folded = fold(char);
    flat += folded;
    for (let k = 0; k < folded.length; k++) owners.push(index);
  });
  const marked = new Array<boolean>(chars.length).fill(false);
  for (const term of terms) {
    let from = 0;
    for (let at = flat.indexOf(term, from); at >= 0; at = flat.indexOf(term, from)) {
      for (let k = at; k < at + term.length; k++) marked[owners[k]] = true;
      from = at + term.length;
    }
  }
  let html = "";
  let open = false;
  chars.forEach((char, index) => {
    if (marked[index] !== open) {
      html += marked[index] ? "<mark>" : "</mark>";
      open = marked[index];
    }
    html += escapeHtml(char);
  });
  return open ? `${html}</mark>` : html;
};

const searchTermsOf = (query: string) => [...new Set(fold(query).split(/\s+/).filter((term) => term.length >= SEARCH_TERM_MIN))].slice(0, SEARCH_TERMS_MAX);

const searchNews = (terms: string[], topic: NewsTopic | null): NewsSearch => {
  const counts = new Map<string, number>(newsTopics().map((candidate) => [candidate.id, 0]));
  const hits: NewsHit[] = [];
  let total = 0;
  if (terms.length === 0) return { total, counts, hits };
  for (const edition of newsLog.allEditions()) {
    for (const item of edition.items) {
      const haystack = fold([item.headline, item.summary, item.take, item.source, topicOf(item.topic).label].join(" "));
      if (!terms.every((term) => haystack.includes(term))) continue;
      total += 1;
      counts.set(item.topic, (counts.get(item.topic) ?? 0) + 1);
      if ((!topic || item.topic === topic.id) && hits.length < SEARCH_RESULTS_MAX) hits.push({ item, edition });
    }
  }
  return { total, counts, hits };
};

const resolveView = (req: FastifyRequest, today: string): { view: PageView; context: PageContext } => {
  const params = req.query as { day?: unknown; q?: unknown; topic?: unknown };
  const recent = newsLog.editions(null, STRIP_DAYS).editions;
  const days = recent.map((edition) => edition.day);
  const oldestDay = newsLog.oldestEditionDay();
  const query = typeof params.q === "string" ? params.q.trim().slice(0, SEARCH_QUERY_MAX) : "";
  const topic = pickTopic(params.topic);
  const terms = searchTermsOf(query);
  if (query) return { view: { kind: "search", query, terms, topic, search: searchNews(terms, topic) }, context: { today, days, oldestDay, selectedDay: null, query } };
  const requested = isNewsDay(params.day) ? params.day : null;
  const edition = requested ? (recent.find((candidate) => candidate.day === requested) ?? newsLog.edition(requested)) : recent[0];
  const context: PageContext = { today, days, oldestDay, selectedDay: requested ?? edition?.day ?? null, query: "" };
  if (requested && !edition) return { view: { kind: "missing", day: requested }, context };
  if (!edition) return { view: { kind: "none" }, context };
  return { view: { kind: "edition", edition, topic, latest: !requested || requested === recent[0]?.day }, context };
};

const picture = (item: NewsEntry, className: string) => {
  const image = safeUrl(item.imageUrl);
  const favicon = faviconOf(linkUrl(item.url));
  return `<div class="${className} ph t-${newsToneOf(newsTopics(), item.topic)}">${favicon ? `<img class="ph-icon" data-fallible src="${escapeHtml(favicon)}" alt="" referrerpolicy="no-referrer">` : ""}${image ? `<img class="ph-photo" data-fallible src="${escapeHtml(image)}" alt="" loading="lazy" referrerpolicy="no-referrer">` : ""}</div>`;
};

const sourceLine = (item: NewsEntry, extra: string) => {
  const favicon = faviconOf(linkUrl(item.url));
  return `<div class="src">${favicon ? `<img data-fallible src="${escapeHtml(favicon)}" alt="" referrerpolicy="no-referrer">` : ""}<span>${escapeHtml(item.source)}</span>${extra}</div>`;
};

const linkOpen = (item: NewsEntry, className: string) => {
  const url = linkUrl(item.url);
  return url ? `<a class="${className}" href="${escapeHtml(url)}" target="_blank" rel="noopener noreferrer">` : `<div class="${className}">`;
};
const linkClose = (item: NewsEntry) => (linkUrl(item.url) ? "</a>" : "</div>");

const topicIcon = (topic: NewsTopic) => `<span class="ti t-${newsToneOf(newsTopics(), topic.id)}">${ICONS[topic.icon]}</span>`;

const bigCard = (item: NewsEntry) => {
  const url = linkUrl(item.url);
  const text = item.take || item.summary;
  return `<article class="big">${picture(item, "pic")}<div class="b">${sourceLine(item, `<span class="tp">${labelOf(item)}</span>`)}<h3>${escapeHtml(item.headline)}</h3>${text ? `<p>${escapeHtml(text)}</p>` : ""}${url ? `<a class="read" href="${escapeHtml(url)}" target="_blank" rel="noopener noreferrer">Ler notícia</a>` : ""}</div></article>`;
};

const midCard = (item: NewsEntry) => `${linkOpen(item, "mid")}${picture(item, "pic")}<div class="b">${sourceLine(item, "")}<h4>${escapeHtml(item.headline)}</h4></div>${linkClose(item)}`;

const launchCard = (item: NewsEntry, position: number) => `${linkOpen(item, "mini")}<i>${position}</i><div><b>${escapeHtml(item.headline)}</b><span>${escapeHtml(item.summary)}</span></div>${linkClose(item)}`;

const shelf = (title: string, count: number, more: string | null, cards: string[], extraClass = "") =>
  `<section class="shelf"><div class="sh"><h2>${title}${count ? ` <i>${count}</i>` : ""}</h2><div class="sh-end">${more ? `<a href="${escapeHtml(more)}">ver tudo →</a>` : ""}<span class="nav"><button type="button" data-scroll="-1" aria-label="Voltar a prateleira">‹</button><button type="button" data-scroll="1" aria-label="Avançar a prateleira">›</button></span></div></div><div class="row${extraClass}">${cards.join("")}</div></section>`;

const splitEdition = (edition: NewsEdition) => {
  const launches = edition.items.filter((item) => topicOf(item.topic).launches);
  const news = edition.items.filter((item) => !launches.includes(item));
  return { highlights: news.filter((item) => item.highlight), rest: news.filter((item) => !item.highlight), launches: [...launches.filter((item) => item.highlight), ...launches.filter((item) => !item.highlight)] };
};

const editionBody = (edition: NewsEdition) => {
  const { highlights, rest, launches } = splitEdition(edition);
  const topics = newsTopics();
  const parts: string[] = [];
  if (highlights.length) parts.push(shelf("Destaques", highlights.length, null, highlights.map(bigCard)));
  for (const topic of [...topics.filter((known) => !known.launches), ...topics.filter((known) => known.launches)]) {
    const items = (topic.launches ? launches : rest).filter((item) => item.topic === topic.id);
    const cards = topic.launches ? items.map((item, index) => launchCard(item, index + 1)) : items.map(midCard);
    if (items.length) parts.push(shelf(`${topicIcon(topic)}${escapeHtml(topic.title)}`, items.length, pageUrl({ day: edition.day, topic: topic.id }), cards));
  }
  return parts.join("");
};

const topicBody = (edition: NewsEdition, topic: NewsTopic) => {
  const items = edition.items.filter((item) => item.topic === topic.id);
  const cards = topic.launches ? items.map((item, index) => launchCard(item, index + 1)) : items.map(midCard);
  if (!items.length) return `<div class="pad"><p class="empty">Esse dia não teve notícia de ${escapeHtml(topic.label)}.</p></div>`;
  return `<section class="pad topic-page"><h2 class="topic-h">${topicIcon(topic)}${escapeHtml(topic.title)} <i>${items.length}</i></h2><div class="grid${topic.launches ? " grid-launch" : ""}">${cards.join("")}</div></section>`;
};

const searchBody = (view: Extract<PageView, { kind: "search" }>, today: string) => {
  const { total, counts, hits: shown } = view.search;
  const matched = view.topic ? (counts.get(view.topic.id) ?? 0) : total;
  if (view.terms.length === 0) return `<div class="pad"><h1 class="count">Busca curta demais</h1><p class="empty">Use palavras com pelo menos ${SEARCH_TERM_MIN} letras.</p></div>`;
  const chip = (label: string, count: number, topic: NewsTopic | null) => {
    const active = view.topic?.id === topic?.id;
    if (!active && count === 0) return `<span class="chip off">${label} <i>${count}</i></span>`;
    return `<a class="chip${active ? " on" : ""}" href="${escapeHtml(pageUrl({ q: view.query, topic: topic?.id }))}">${label} <i>${count}</i></a>`;
  };
  const chips = [chip("Todas", total, null), ...newsTopics().map((topic) => chip(escapeHtml(topic.label), counts.get(topic.id) ?? 0, topic))].join("");
  const groups: { edition: NewsEdition; hits: NewsHit[] }[] = [];
  for (const hit of shown) {
    const last = groups.at(-1);
    if (last && last.edition.day === hit.edition.day) last.hits.push(hit);
    else groups.push({ edition: hit.edition, hits: [hit] });
  }
  const hitHtml = ({ item, edition }: NewsHit) => {
    const url = linkUrl(item.url);
    return `<article class="hit">${picture(item, "pic")}<div>${sourceLine(item, `<span class="tp">${labelOf(item)}</span>`)}<h3>${highlightTerms(item.headline, view.terms)}</h3>${item.summary ? `<p>${highlightTerms(item.summary, view.terms)}</p>` : ""}<div class="go">${url ? `<a href="${escapeHtml(url)}" target="_blank" rel="noopener noreferrer">Ler notícia ↗</a>` : ""}<a href="${escapeHtml(pageUrl({ day: edition.day }))}">Ver a edição do dia →</a></div></div></article>`;
  };
  const heading = `<h1 class="count">${countLabel(matched, "notícia", "notícias")} com <em>“${escapeHtml(view.query)}”</em></h1>`;
  const capped = matched > shown.length ? `<p class="end">Mostrando as ${shown.length} mais recentes de ${matched}. Use mais palavras para achar mais rápido.</p>` : `<p class="end">Fim dos resultados. A busca olha todas as edições.</p>`;
  const results = shown.length
    ? groups.map((group) => `<section class="group"><h2 class="gh">${escapeHtml(relativeDayLabel(group.edition, today))}</h2>${group.hits.map(hitHtml).join("")}</section>`).join("") + capped
    : `<p class="empty">Tente outra palavra ou tire um filtro.</p>`;
  return `<div class="pad">${heading}<nav class="filters" aria-label="Filtrar por tema">${chips}</nav>${results}</div>`;
};

const dayStrip = (context: PageContext) => {
  const days = [...context.days];
  if (context.selectedDay && !days.includes(context.selectedDay)) days.push(context.selectedDay);
  const chips = days.map((day) => {
    const active = day === context.selectedDay;
    return `<a class="day${active ? " on" : ""}" href="${escapeHtml(pageUrl({ day }))}"${active ? ' aria-current="page"' : ""}><small>${dayChipLabel(day, context.today)}</small><b>${Number(day.slice(8, 10))}</b></a>`;
  });
  const min = context.oldestDay ? ` min="${escapeHtml(context.oldestDay)}"` : "";
  const picker = `<form class="day cal" action="/news" method="get"><label>${CALENDAR_ICON}<span>Outra data</span><input type="date" name="day"${min} max="${escapeHtml(context.today)}" aria-label="Escolher outra data"></label><button class="sr" type="submit">Ir</button></form>`;
  return `<nav class="days" aria-label="Edições por dia">${chips.join("")}${picker}</nav>`;
};

const header = (view: PageView, context: PageContext) => {
  const back = view.kind === "edition" ? (view.topic ? pageUrl({ day: view.latest ? null : view.edition.day }) : view.latest ? "/" : "/news") : view.kind === "none" ? "/" : "/news";
  const clear = context.query ? `<a class="clear" href="/news" aria-label="Limpar a busca">${CLEAR_ICON}</a>` : "<kbd>/</kbd>";
  return `<header class="pad top"><a class="back" href="${escapeHtml(back)}">${BACK_ICON} Voltar</a><form class="search${context.query ? " on" : ""}" action="/news" method="get" role="search">${SEARCH_ICON}<input type="search" name="q" value="${escapeHtml(context.query)}" maxlength="${SEARCH_QUERY_MAX}" placeholder="Buscar em todas as notícias" aria-label="Buscar em todas as notícias" autocomplete="off">${clear}</form></header>`;
};

const editionIntro = (edition: NewsEdition) =>
  `<div class="pad lead"><p class="eyebrow">${escapeHtml(edition.date)}</p><h1>${escapeHtml(edition.title)}</h1>${edition.intro ? `<p class="intro">${escapeHtml(edition.intro)}</p>` : ""}</div>`;

const metaTags = (view: PageView) => {
  const edition = view.kind === "edition" ? view.edition : null;
  const title = edition ? `${edition.title} · ${edition.date}` : view.kind === "search" ? `Busca: ${view.query} · Notícias da Revoada` : "Notícias da Revoada";
  const description = edition?.intro ?? "As notícias que a Revoada separa toda manhã.";
  const image = edition ? safeUrl(splitEdition(edition).highlights.find((item) => safeUrl(item.imageUrl))?.imageUrl) : null;
  const latest = view.kind === "edition" ? view.latest : true;
  const url = `${config.publicUrl}${edition && !latest ? pageUrl({ day: edition.day }) : "/news"}`;
  return [
    `<title>${escapeHtml(title)}</title>`,
    `<meta name="description" content="${escapeHtml(description)}">`,
    `<meta property="og:site_name" content="Revoada">`,
    `<meta property="og:type" content="website">`,
    `<meta property="og:title" content="${escapeHtml(title)}">`,
    `<meta property="og:description" content="${escapeHtml(description)}">`,
    `<meta property="og:url" content="${escapeHtml(url)}">`,
    image ? `<meta property="og:image" content="${escapeHtml(image)}">` : "",
    `<meta name="twitter:card" content="${image ? "summary_large_image" : "summary"}">`,
  ].join("");
};

const STYLE = `
*{box-sizing:border-box}html{color-scheme:dark}
body{margin:0;min-height:100vh;background:#0e0f1a radial-gradient(120% 60% at 0% 0%,#2b1f55 0%,#141327 50%,#0e0f1a 100%) no-repeat;color:#fff;font-family:Inter,system-ui,-apple-system,"Segoe UI",sans-serif;-webkit-font-smoothing:antialiased}
a{color:inherit;text-decoration:none}img{display:block}button{font:inherit;cursor:pointer}
.page{max-width:1180px;margin:0 auto;padding:18px 0 48px}
.pad{padding:0 20px}
.sr{position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0);white-space:nowrap}
a:focus-visible,button:focus-visible,input:focus-visible{outline:2px solid #a9a6ff;outline-offset:2px}
.top{display:flex;align-items:center;gap:10px}
.back{display:inline-flex;align-items:center;gap:2px;flex:none;background:#ffffff1a;border:1px solid #ffffff26;border-radius:999px;padding:7px 14px 7px 9px;font-weight:600;font-size:13.5px}
.back:hover{background:#ffffff26}
.search{flex:1;min-width:0;display:flex;align-items:center;gap:8px;background:#ffffff12;border:1px solid #ffffff22;border-radius:999px;padding:0 8px 0 13px;color:#b9b6d6}
.search:focus-within,.search.on{background:#ffffff1f;border-color:#a9a6ff;box-shadow:0 0 0 3px #a9a6ff33;color:#fff}
.search input{flex:1;min-width:0;background:none;border:0;outline:0;color:#fff;font:inherit;font-size:14px;padding:9px 0}
.search input::placeholder{color:#9895bd}
.search input::-webkit-search-cancel-button{display:none}
.search .clear{display:grid;place-items:center;width:22px;height:22px;border-radius:50%;background:#ffffff26;color:#fff}
kbd{font-family:inherit;font-size:11px;border:1px solid #ffffff30;border-radius:5px;padding:0 5px;color:#b9b6d6}
.lead{margin-top:20px}
.eyebrow{margin:0;font-size:12px;font-weight:700;letter-spacing:.08em;text-transform:uppercase;color:#a9a6ff}
h1{font-size:28px;margin:4px 0 6px;font-weight:800;letter-spacing:-.02em}
.intro{margin:0;max-width:760px;color:#cfcce6;font-size:15px;line-height:1.5}
.days{display:flex;gap:8px;overflow-x:auto;padding:16px 20px 2px;scrollbar-width:none}
.days::-webkit-scrollbar,.row::-webkit-scrollbar{display:none}
.day{flex:none;display:grid;justify-items:center;gap:1px;min-width:56px;padding:7px 10px;border-radius:12px;background:#ffffff0d;border:1px solid #ffffff17;color:#cfcce6}
.day:hover{background:#ffffff1a}
.day small{font-size:10.5px;text-transform:uppercase;letter-spacing:.06em;color:#9895bd;font-weight:600}
.day b{font-size:17px;font-weight:700}
.day.on{background:#fff;color:#141327;border-color:#fff}.day.on small{color:#5b58a0}
.day.cal{position:relative;margin:0;padding:0;display:flex}
.day.cal label{display:flex;align-items:center;gap:6px;padding:0 12px;font-size:12.5px;font-weight:600;cursor:pointer}
.day.cal input{position:absolute;inset:0;opacity:0;width:100%;height:100%;cursor:pointer;color-scheme:dark}
.shelf{margin-top:24px}
.sh{display:flex;justify-content:space-between;align-items:center;gap:12px;padding:0 20px;margin-bottom:10px}
.sh h2,.topic-h{display:flex;align-items:center;gap:8px;margin:0;font-size:16px;font-weight:700}
.sh h2 i,.topic-h i{font-style:normal;font-size:12px;color:#9895bd;font-weight:600}
.sh-end{display:flex;align-items:center;gap:12px;font-size:12.5px;color:#a9a6ff;flex:none}
.sh-end a:hover{text-decoration:underline}
.nav{display:none;gap:4px}
.nav button{width:28px;height:28px;border-radius:50%;border:1px solid #ffffff26;background:#ffffff12;color:#fff;font-size:17px;line-height:1}
.nav button:hover{background:#ffffff26}
@media (hover:hover) and (min-width:700px){.nav{display:flex}}
.ti{display:inline-grid;place-items:center;width:24px;height:24px;border-radius:7px;flex:none}
.ti svg{width:14px;height:14px}
.ti{--c:#9895bd}.t-1{--c:#a9a6ff}.t-2{--c:#5cc8ff}.t-3{--c:#ffb547}.t-4{--c:#ff6154}.t-5{--c:#5fd39a}.t-6{--c:#f9a8d4}
.ti{background:color-mix(in srgb,var(--c) 22%,transparent);color:var(--c)}
.row{display:flex;gap:12px;overflow-x:auto;padding:0 20px 6px;scroll-padding:0 20px;scroll-snap-type:x mandatory;scrollbar-width:none}
.row>*{scroll-snap-align:start;flex:none}
.ph{position:relative;display:grid;place-items:center;overflow:hidden;background:radial-gradient(120% 120% at 20% 0%,color-mix(in srgb,var(--c) 45%,#1b1a33),#15142a)}
.ph-icon{width:28px;height:28px;border-radius:7px}
.ph-photo{position:absolute;inset:0;width:100%;height:100%;object-fit:cover}
.big{width:min(320px,82vw);display:flex;flex-direction:column;background:#ffffff10;border:1px solid #ffffff1c;border-radius:16px;overflow:hidden}
.big .pic{height:170px}
.big .b{display:flex;flex-direction:column;flex:1;padding:12px 14px 14px}
.src{display:flex;align-items:center;gap:6px;min-width:0;font-size:11.5px;color:#b9b6d6;font-weight:600}
.src img{width:16px;height:16px;border-radius:4px;flex:none}
.src>span:first-of-type{white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.tp{margin-left:auto;flex:none;background:#ffffff1f;border-radius:999px;padding:1px 8px;font-size:10.5px;color:#fff}
.big h3{font-size:16px;line-height:1.3;margin:8px 0 6px}
.big p{margin:0 0 12px;font-size:13px;line-height:1.45;color:#cfcce6}
.read{margin-top:auto;align-self:flex-start;background:#fff;color:#141327;border-radius:8px;padding:7px 13px;font-weight:700;font-size:12.5px}
.read:hover{background:#e6e4ff}
.mid{width:220px;background:#ffffff0d;border:1px solid #ffffff17;border-radius:14px;overflow:hidden;transition:background .15s}
a.mid:hover,a.mini:hover,a.hit:hover{background:#ffffff1a}
.mid .pic{height:104px}
.mid .b{padding:9px 11px 12px}
.mid h4{font-size:13.5px;line-height:1.32;margin:7px 0 0}
.mini{width:230px;display:grid;grid-template-columns:34px 1fr;gap:10px;align-items:center;background:#ffffff0d;border:1px solid #ffffff17;border-radius:12px;padding:10px 11px;transition:background .15s}
.mini i{width:34px;height:34px;border-radius:9px;background:#ff6154;display:grid;place-items:center;font-style:normal;font-weight:800}
.mini div{min-width:0}.mini b{display:block;font-size:13.5px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.mini span{display:block;font-size:12px;color:#b9b6d6;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;margin-top:1px}
.topic-page{margin-top:24px}
.topic-h{font-size:20px;margin-bottom:14px}
.grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(220px,1fr));gap:12px}
.grid .mid,.grid .mini{width:auto}
.grid-launch{grid-template-columns:repeat(auto-fill,minmax(260px,1fr))}
.count{margin:22px 0 12px;font-size:22px}
.count em{font-style:normal;color:#a9a6ff}
.filters{display:flex;gap:8px;flex-wrap:wrap}
.chip{display:inline-flex;align-items:center;gap:6px;border-radius:999px;padding:6px 12px;font-size:12.5px;font-weight:600;background:#ffffff0d;border:1px solid #ffffff1c;color:#cfcce6}
a.chip:hover{background:#ffffff1a}
.chip i{font-style:normal;font-size:11px;color:#9895bd}
.chip.on{background:#fff;color:#141327;border-color:#fff}.chip.on i{color:#5b58a0}
.chip.off{opacity:.45}
.group{margin-top:22px}
.gh{display:flex;align-items:center;gap:10px;margin:0 0 10px;font-size:12px;font-weight:700;color:#b9b6d6;text-transform:uppercase;letter-spacing:.07em}
.gh:after{content:"";flex:1;height:1px;background:#ffffff1c}
.hit{display:grid;grid-template-columns:140px 1fr;gap:14px;background:#ffffff0d;border:1px solid #ffffff17;border-radius:14px;padding:10px;margin-bottom:10px}
.hit .pic{height:92px;border-radius:9px}
.hit h3{font-size:15.5px;line-height:1.3;margin:7px 0 4px}
.hit p{font-size:13px;line-height:1.45;margin:0;color:#cfcce6}
.hit .go{display:flex;flex-wrap:wrap;gap:14px;margin-top:8px;font-size:12.5px;font-weight:600;color:#a9a6ff}
.hit .go a:hover{text-decoration:underline}
mark{background:#a9a6ff3d;color:#fff;border-radius:3px;padding:0 2px;box-shadow:inset 0 -2px 0 #a9a6ff}
.end,.empty{margin:14px 0 0;text-align:center;font-size:13px;color:#9895bd}
.empty{margin-top:40px;font-size:15px}
.empty a{color:#a9a6ff;text-decoration:underline}
@media (max-width:560px){.pad,.sh{padding-left:16px;padding-right:16px}.row{padding:0 16px 6px;scroll-padding:0 16px}.days{padding-left:16px;padding-right:16px}h1{font-size:24px}.hit{grid-template-columns:96px 1fr}.hit .pic{height:72px}kbd{display:none}}
`;

const SCRIPT = `
document.querySelectorAll("img[data-fallible]").forEach((img) => {
  const drop = () => img.remove();
  if (img.complete && img.naturalWidth === 0) drop();
  else img.addEventListener("error", drop);
});
const search = document.querySelector('input[name="q"]');
document.addEventListener("keydown", (event) => {
  if (event.key !== "/" || !search || event.target instanceof HTMLInputElement || event.metaKey || event.ctrlKey) return;
  event.preventDefault();
  search.focus();
  search.select();
});
const picker = document.querySelector('input[name="day"]');
picker?.addEventListener("change", () => picker.value && picker.form.submit());
document.querySelectorAll("[data-scroll]").forEach((button) => {
  button.addEventListener("click", () => {
    const row = button.closest(".shelf")?.querySelector(".row");
    row?.scrollBy({ left: Number(button.dataset.scroll) * row.clientWidth * 0.8, behavior: "smooth" });
  });
});
document.querySelector(".day.on")?.scrollIntoView({ block: "nearest", inline: "nearest" });
`;

export const renderNewsPage = (view: PageView, context: PageContext, nonce: string) => {
  let body: string;
  if (view.kind === "search") body = searchBody(view, context.today);
  else if (view.kind === "edition") body = `${view.topic ? "" : editionIntro(view.edition)}${dayStrip(context)}${view.topic ? topicBody(view.edition, view.topic) : editionBody(view.edition)}`;
  else if (view.kind === "missing") body = `${dayStrip(context)}<div class="pad"><p class="empty">Não teve edição nesse dia. <a href="/news">Ver a edição mais recente</a></p></div>`;
  else body = `<div class="pad"><p class="empty">Ainda não saiu nenhuma edição.</p></div>`;
  return `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><meta name="theme-color" content="#141327">${metaTags(view)}<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin><link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700;800&display=swap"><style nonce="${nonce}">${STYLE}</style></head><body><main class="page">${header(view, context)}${body}</main><script nonce="${nonce}">${SCRIPT}</script></body></html>`;
};

export const wantsNewsPage = (req: FastifyRequest) => !bearerToken(req) || (req.headers.accept ?? "").includes("text/html");

export const sendNewsPage = (req: FastifyRequest, reply: FastifyReply, today: string) => {
  const nonce = randomBytes(16).toString("base64");
  const { view, context } = resolveView(req, today);
  const csp = [
    "default-src 'none'",
    "img-src https: data:",
    `style-src 'nonce-${nonce}' https://fonts.googleapis.com`,
    "font-src https://fonts.gstatic.com",
    `script-src 'nonce-${nonce}'`,
    "form-action 'self'",
    "base-uri 'none'",
    "frame-ancestors 'none'",
  ].join("; ");
  return reply
    .code(view.kind === "missing" ? 404 : 200)
    .header("content-type", "text/html; charset=utf-8")
    .header("cache-control", "no-cache")
    .header("content-security-policy", csp)
    .header("x-content-type-options", "nosniff")
    .header("referrer-policy", "no-referrer")
    .header("x-robots-tag", "noindex")
    .send(renderNewsPage(view, context, nonce));
};
