import { newsTopicOf, newsTopicsInOrder, type NewsEdition, type NewsEntry, type NewsTopic } from "@parrot/shared";

const FEATURED_MAX = 3;
const CARD_TITLE_MAX = 150;
const CARD_BODY_MAX = 200;
const CARD_SUBTEXT_MAX = 200;
const SUMMARY_MIN = 40;
const FALLBACK_TEXT_MAX = 3000;

type TextObject = { type: "plain_text" | "mrkdwn"; text: string };
type SlackBlock = Record<string, unknown>;
export interface SlackNewsMessage {
  text: string;
  blocks: SlackBlock[];
  unfurl_links: false;
  unfurl_media: false;
}

const escapeMrkdwn = (value: string) => value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

const clip = (value: string, max: number) => (value.length <= max ? value : `${value.slice(0, Math.max(0, max - 1)).trimEnd()}…`);

const fitMrkdwn = (raw: string, max: number) => {
  let size = Math.min(raw.length, max);
  let escaped = escapeMrkdwn(clip(raw, size));
  while (escaped.length > max && size > 1) {
    size--;
    escaped = escapeMrkdwn(clip(raw, size));
  }
  return escaped;
};

const hostOf = (url: string | null) => {
  if (!url) return null;
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return null;
  }
};

const sourceIcon = (item: NewsEntry) => {
  const host = hostOf(item.url);
  if (!host) return { slack_icon: { type: "icon", name: "globe" } };
  return { icon: { type: "image", image_url: `https://www.google.com/s2/favicons?domain=${encodeURIComponent(host)}&sz=128`, alt_text: item.source || host } };
};

const cardBody = (item: NewsEntry): TextObject => {
  const headline = `*${fitMrkdwn(item.headline, CARD_BODY_MAX - 2)}*`;
  const room = CARD_BODY_MAX - headline.length - 1;
  if (!item.summary || room < SUMMARY_MIN) return { type: "mrkdwn", text: headline };
  return { type: "mrkdwn", text: `${headline}\n${fitMrkdwn(item.summary, room)}` };
};

const readButton = (item: NewsEntry) => ({ type: "button", text: { type: "plain_text", text: "Ler notícia" }, url: item.url, action_id: `news_${item.id}` });

const featuredCard = (item: NewsEntry, topics: readonly NewsTopic[]): SlackBlock => {
  const card: SlackBlock = {
    type: "card",
    ...sourceIcon(item),
    title: { type: "plain_text", text: clip(item.source || hostOf(item.url) || "Notícia", CARD_TITLE_MAX) },
    subtitle: { type: "plain_text", text: newsTopicOf(topics, item.topic).label },
    body: cardBody(item),
  };
  if (item.take) card.subtext = { type: "mrkdwn", text: fitMrkdwn(item.take, CARD_SUBTEXT_MAX) };
  if (item.url) card.actions = [readButton(item)];
  return card;
};

const joinLabels = (labels: string[]) => (labels.length <= 1 ? labels.join("") : `${labels.slice(0, -1).join(", ")} e ${labels.at(-1)}`);

const plural = (count: number, one: string, many: string) => (count === 1 ? `1 ${one}` : `${count} ${many}`);

const remainderLine = (news: NewsEntry[], launches: NewsEntry[], topics: readonly NewsTopic[]) => {
  const parts: string[] = [];
  if (news.length) parts.push(`mais ${plural(news.length, "notícia", "notícias")} (${joinLabels(newsTopicsInOrder(news, topics).map((topic) => topic.label))})`);
  if (launches.length) parts.push(`${plural(launches.length, "lançamento", "lançamentos")} (${joinLabels(newsTopicsInOrder(launches, topics).map((topic) => topic.label))})`);
  return parts.length ? `Na página tem ${parts.join(" e ")}.` : null;
};

export const editionPageUrl = (edition: NewsEdition, parrotUrl: string) => `${parrotUrl}/news?day=${edition.day}`;

export const slackNewsMessage = (edition: NewsEdition, parrotUrl: string, topics: readonly NewsTopic[]): SlackNewsMessage => {
  const isLaunch = (item: NewsEntry) => newsTopicOf(topics, item.topic).launches;
  const news = edition.items.filter((item) => !isLaunch(item));
  const ordered = [...news.filter((item) => item.highlight), ...newsTopicsInOrder(news, topics).flatMap((topic) => news.filter((item) => !item.highlight && item.topic === topic.id))];
  const featured = ordered.slice(0, FEATURED_MAX);
  const rest = ordered.slice(FEATURED_MAX);
  const launches = edition.items.filter(isLaunch);
  const heading = `:newspaper: *${escapeMrkdwn(edition.title)}* · ${escapeMrkdwn(edition.date)}`;
  const pageUrl = editionPageUrl(edition, parrotUrl);
  const remainder = remainderLine(rest, launches, topics);
  const blocks: SlackBlock[] = [{ type: "section", text: { type: "mrkdwn", text: edition.intro ? `${heading}\n${escapeMrkdwn(edition.intro)}` : heading } }];
  if (featured.length) blocks.push({ type: "carousel", elements: featured.map((item) => featuredCard(item, topics)) });
  blocks.push({ type: "actions", elements: [{ type: "button", style: "primary", text: { type: "plain_text", text: "Ver todas as notícias" }, url: pageUrl, action_id: "news_page" }] });
  if (remainder) blocks.push({ type: "context", elements: [{ type: "mrkdwn", text: escapeMrkdwn(remainder) }] });
  return { text: clip(`${edition.title} · ${edition.date}: ${edition.intro}`, FALLBACK_TEXT_MAX), blocks, unfurl_links: false, unfurl_media: false };
};
