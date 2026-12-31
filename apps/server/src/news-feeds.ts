export interface NewsFeed {
  source: string;
  url: string;
  topic: string;
  aggregator?: boolean;
  format?: "rss" | "tabnews";
  previousDayIn?: string;
  maxItems?: number;
}

export interface FeedEntry {
  title: string;
  url: string;
  summary: string;
  publishedAt: number;
  imageUrl: string | null;
}

export const FEED_MAX_BYTES = 6 * 1024 * 1024;
const SUMMARY_MAX = 420;
const NAMED_ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", hellip: "…", mdash: "—", ndash: "–", rsquo: "’", lsquo: "‘", rdquo: "”", ldquo: "“", laquo: "«", raquo: "»", middot: "·", bull: "•", copy: "©", reg: "®", trade: "™" };

const codePoint = (value: number) => (Number.isInteger(value) && value > 0 && value <= 0x10ffff ? String.fromCodePoint(value) : "");

const decodeEntities = (text: string) =>
  text
    .replace(/&#x([0-9a-f]+);/gi, (_, hex: string) => codePoint(Number.parseInt(hex, 16)))
    .replace(/&#(\d+);/g, (_, dec: string) => codePoint(Number(dec)))
    .replace(/&([a-z]+);/gi, (match, name: string) => NAMED_ENTITIES[name.toLowerCase()] ?? match);

const unwrapCdata = (raw: string) => raw.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1");

const escapeRegExp = (value: string) => value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

const tagContent = (block: string, names: string[]) => {
  for (const name of names) {
    const match = new RegExp(`<${escapeRegExp(name)}(?:\\s[^>]*)?>([\\s\\S]*?)</${escapeRegExp(name)}>`, "i").exec(block);
    if (match?.[1]?.trim()) return unwrapCdata(match[1]).trim();
  }
  return "";
};

const openTags = (block: string, name: string) => block.match(new RegExp(`<${escapeRegExp(name)}\\b[^>]*>`, "gi")) ?? [];

const attribute = (tag: string, name: string) => {
  const match = new RegExp(`\\s${escapeRegExp(name)}\\s*=\\s*("([^"]*)"|'([^']*)')`, "i").exec(tag);
  const value = match?.[2] ?? match?.[3];
  return value === undefined ? null : decodeEntities(value).trim();
};

const httpUrl = (value: string | null | undefined) => {
  if (!value) return null;
  try {
    const url = new URL(value);
    return url.protocol === "https:" || url.protocol === "http:" ? url.toString() : null;
  } catch {
    return null;
  }
};

export const plainText = (html: string) =>
  decodeEntities(decodeEntities(unwrapCdata(html)).replace(/<(script|style)\b[\s\S]*?<\/\1>/gi, " ").replace(/<[^>]+>/g, " "))
    .replace(/\s+/g, " ")
    .trim();

const entryLink = (block: string) => {
  const hrefs = openTags(block, "link")
    .map((tag) => ({ rel: attribute(tag, "rel") ?? "alternate", href: httpUrl(attribute(tag, "href")) }))
    .filter((link) => link.href !== null);
  const alternate = hrefs.find((link) => link.rel === "alternate") ?? hrefs[0];
  if (alternate?.href) return alternate.href;
  return httpUrl(plainText(tagContent(block, ["link"]))) ?? httpUrl(plainText(tagContent(block, ["guid", "id"])));
};

const entryImage = (block: string, html: string) => {
  for (const name of ["media:content", "media:thumbnail", "enclosure"]) {
    for (const tag of openTags(block, name)) {
      const url = httpUrl(attribute(tag, "url"));
      if (!url) continue;
      const type = attribute(tag, "type") ?? attribute(tag, "medium") ?? "";
      if (name === "media:thumbnail" || /image/i.test(type) || /\.(jpe?g|png|webp|gif|avif)(\?|$)/i.test(url)) return url;
    }
  }
  const image = /<img\b[^>]*>/i.exec(decodeEntities(unwrapCdata(html)))?.[0];
  return image ? httpUrl(attribute(image, "src")) : null;
};

const entryDate = (block: string) => {
  for (const name of ["pubDate", "dc:date", "published", "updated", "a10:updated"]) {
    const parsed = Date.parse(plainText(tagContent(block, [name])));
    if (Number.isFinite(parsed)) return parsed;
  }
  return null;
};

export const parseFeed = (xml: string): FeedEntry[] => {
  const blocks = xml.slice(0, FEED_MAX_BYTES).match(/<(item|entry)(?:\s[^>]*)?>[\s\S]*?<\/\1>/gi) ?? [];
  return blocks
    .map((block): FeedEntry | null => {
      const title = plainText(tagContent(block, ["title"]));
      const url = entryLink(block);
      const publishedAt = entryDate(block);
      if (!title || !url || publishedAt === null) return null;
      const html = tagContent(block, ["content:encoded", "content", "description", "summary"]);
      const summary = plainText(tagContent(block, ["description", "summary"]) || html).replace(/\s*Discussion\s*\|\s*Link\s*$/i, "").slice(0, SUMMARY_MAX);
      return { title: title.slice(0, 300), url, summary, publishedAt, imageUrl: entryImage(block, html) };
    })
    .filter((entry): entry is FeedEntry => entry !== null);
};

const TRACKING_PARAM = /^(utm_[a-z]+|ref|ref_src|fbclid|gclid|mc_cid|mc_eid|ncid|cmpid|guccounter|sr_share)$/i;

export const cleanUrl = (raw: string) => {
  const url = new URL(raw);
  url.hash = "";
  for (const key of [...url.searchParams.keys()]) if (TRACKING_PARAM.test(key)) url.searchParams.delete(key);
  return url.toString();
};

export const urlKey = (raw: string) => {
  const url = new URL(cleanUrl(raw));
  return `${url.hostname.replace(/^www\./, "").toLowerCase()}${url.pathname.replace(/\/+$/, "")}${url.search}`;
};

export const sourceOf = (feed: NewsFeed, url: string) => (feed.aggregator ? new URL(url).hostname.replace(/^www\./, "") : feed.source);

export const markdownText = (markdown: string) =>
  markdown
    .replace(/!\[[^\]]*\]\([^)]*\)/g, " ")
    .replace(/\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/[#*_>`~|]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, SUMMARY_MAX);

export interface TabNewsEntry {
  owner: string;
  slug: string;
  title: string;
  publishedAt: number;
}

export const tabNewsEntries = (list: unknown): TabNewsEntry[] =>
  (Array.isArray(list) ? list : [])
    .map((raw): TabNewsEntry | null => {
      const item = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
      const publishedAt = Date.parse(String(item.published_at ?? ""));
      if (typeof item.owner_username !== "string" || typeof item.slug !== "string" || typeof item.title !== "string" || !Number.isFinite(publishedAt)) return null;
      return { owner: item.owner_username, slug: item.slug, title: item.title.trim().slice(0, 300), publishedAt };
    })
    .filter((entry): entry is TabNewsEntry => entry !== null);

export const dayIn = (timestamp: number, timeZone: string) => new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(timestamp));

export const inWindow = (feed: NewsFeed, publishedAt: number, now: number, maxAgeMs: number) =>
  feed.previousDayIn ? dayIn(publishedAt, feed.previousDayIn) === dayIn(now - 86_400_000, feed.previousDayIn) : publishedAt <= now + 3_600_000 && now - publishedAt <= maxAgeMs;
