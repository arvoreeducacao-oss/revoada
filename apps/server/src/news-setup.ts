import { readFileSync } from "node:fs";
import { join } from "node:path";
import { NEWS_ICONS, NEWS_TOPICS_MAX, isNewsTopicId, type NewsIcon, type NewsTopic } from "@parrot/shared";
import type { NewsFeed } from "./news-feeds.js";

export interface NewsSetup {
  bot: { name: string; handle: string };
  topics: NewsTopic[];
  feeds: NewsFeed[];
  instructions: string;
}

type Raw = Record<string, unknown>;

const record = (value: unknown): Raw => (value && typeof value === "object" && !Array.isArray(value) ? (value as Raw) : {});
const list = (value: unknown): Raw[] => (Array.isArray(value) ? value.map(record) : []);
const text = (value: unknown) => (typeof value === "string" ? value.trim() : "");

const refuse = (what: string): never => {
  throw new Error(`news.json: ${what}`);
};

const readTopic = (raw: Raw): NewsTopic => {
  const id = isNewsTopicId(raw.id) ? raw.id : refuse(`tema sem id válido (${JSON.stringify(raw.id)})`);
  const label = text(raw.label) || refuse(`o tema ${id} não tem label`);
  const icon = NEWS_ICONS.includes(raw.icon as NewsIcon) ? (raw.icon as NewsIcon) : refuse(`o ícone do tema ${id} tem de ser um destes: ${NEWS_ICONS.join(", ")}`);
  return { id, label, title: text(raw.title) || label, icon, launches: raw.launches === true };
};

const readFeed = (raw: Raw, topics: NewsTopic[]): NewsFeed => {
  const source = text(raw.source) || refuse("fonte sem nome");
  const url = text(raw.url);
  if (!URL.canParse(url) || !/^https?:$/.test(new URL(url).protocol)) refuse(`o endereço de ${source} não serve (${url})`);
  const topic = topics.some((known) => known.id === raw.topic) ? (raw.topic as string) : refuse(`o tema de ${source} não existe (${JSON.stringify(raw.topic)})`);
  if (raw.format !== undefined && raw.format !== "rss" && raw.format !== "tabnews") refuse(`o formato de ${source} tem de ser rss ou tabnews`);
  const { maxItems } = raw;
  if (maxItems !== undefined && !(Number.isInteger(maxItems) && (maxItems as number) > 0)) refuse(`o maxItems de ${source} tem de ser um inteiro maior que zero`);
  return {
    source,
    url,
    topic,
    ...(raw.aggregator === true ? { aggregator: true } : {}),
    ...(raw.format ? { format: raw.format as NewsFeed["format"] } : {}),
    ...(text(raw.previousDayIn) ? { previousDayIn: text(raw.previousDayIn) } : {}),
    ...(maxItems === undefined ? {} : { maxItems: maxItems as number }),
  };
};

export const parseNewsSetup = (input: unknown, instructions: string): NewsSetup => {
  const raw = record(input);
  const bot = record(raw.bot);
  const topics = list(raw.topics).map(readTopic);
  if (topics.length === 0 || topics.length > NEWS_TOPICS_MAX) refuse(`precisa de 1 a ${NEWS_TOPICS_MAX} temas`);
  if (new Set(topics.map((topic) => topic.id)).size !== topics.length) refuse("tema repetido");
  const feeds = list(raw.feeds).map((feed) => readFeed(feed, topics));
  if (feeds.length === 0) refuse("precisa de pelo menos uma fonte");
  if (!instructions.trim()) refuse("instructions.md está vazio");
  return { bot: { name: text(bot.name) || "Notícias", handle: isNewsTopicId(bot.handle) ? bot.handle : "news" }, topics, feeds, instructions: instructions.trim() };
};

export const readNewsSetup = (directory: string): NewsSetup | null =>
  directory ? parseNewsSetup(JSON.parse(readFileSync(join(directory, "news.json"), "utf8")), readFileSync(join(directory, "instructions.md"), "utf8")) : null;
