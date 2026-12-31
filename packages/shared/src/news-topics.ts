export const NEWS_ICONS = ["spark", "chip", "shield", "launch", "globe", "book"] as const;
export type NewsIcon = (typeof NEWS_ICONS)[number];

export interface NewsTopic {
  id: string;
  label: string;
  title: string;
  icon: NewsIcon;
  launches: boolean;
}

export const NEWS_TOPICS_MAX = 6;
export const isNewsTopicId = (value: unknown): value is string => typeof value === "string" && /^[a-z][a-z0-9-]{0,23}$/.test(value);

export const newsTopicOf = (topics: readonly NewsTopic[], id: string): NewsTopic => topics.find((topic) => topic.id === id) ?? { id, label: "Outras", title: "Outras notícias", icon: "globe", launches: false };

export const newsToneOf = (topics: readonly NewsTopic[], id: string) => topics.findIndex((topic) => topic.id === id) + 1;

export const newsTopicsInOrder = (items: { topic: string }[], topics: readonly NewsTopic[]) => {
  const present = [...new Set(items.map((item) => item.topic))].map((id) => newsTopicOf(topics, id));
  return [...present.filter((topic) => !topic.launches), ...present.filter((topic) => topic.launches)];
};
