import { config } from "./config.js";
import { readNewsSetup, type NewsSetup } from "./news-setup.js";

const load = (): { setup: NewsSetup | null; problem: string | null } => {
  try {
    const setup = readNewsSetup(config.news.directory);
    return { setup, problem: setup ? null : "REVOADA_NEWS_DIR vazio" };
  } catch (error) {
    return { setup: null, problem: (error as Error).message };
  }
};

let current: ReturnType<typeof load> | null = null;

const read = () => (current ??= load());

export const newsSetup = () => read().setup;

export const newsProblem = () => read().problem;

export const newsTopics = () => newsSetup()?.topics ?? [];
