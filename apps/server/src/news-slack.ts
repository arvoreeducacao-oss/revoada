import type { FastifyBaseLogger } from "fastify";
import { config } from "./config.js";
import { newsLog, type NewsRun } from "./db.js";
import { newsTopics } from "./news-current.js";
import { slackNewsMessage, type SlackNewsMessage } from "./news-slack-message.js";

const SLACK_POST_URL = "https://slack.com/api/chat.postMessage";
const REQUEST_TIMEOUT_MS = 15_000;
export const SLACK_MAX_ATTEMPTS = 3;
export const SLACK_RETRY_AFTER_MS = 15 * 60_000;

export const postSlackMessage = async (channel: string, message: SlackNewsMessage) => {
  const response = await fetch(SLACK_POST_URL, {
    method: "POST",
    headers: { authorization: `Bearer ${config.news.slackToken}`, "content-type": "application/json; charset=utf-8" },
    body: JSON.stringify({ channel, ...message }),
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
  });
  const body = (await response.json().catch(() => null)) as { ok?: boolean; ts?: string; error?: string; response_metadata?: { messages?: string[] } } | null;
  if (!body?.ok || !body.ts) {
    const detail = [body?.error ?? `HTTP ${response.status}`, ...(body?.response_metadata?.messages ?? [])].join(" · ");
    throw new Error(`o Slack recusou: ${detail}`);
  }
  return body.ts;
};

export const slackEnabled = () => Boolean(config.news.slackToken && config.news.slackChannel);

export const slackDue = (run: NewsRun | undefined, now = Date.now()) => {
  if (!run || run.status !== "posted" || run.slack.ts) return false;
  if (run.slack.attempts >= SLACK_MAX_ATTEMPTS) return false;
  return !run.slack.updatedAt || now - Date.parse(run.slack.updatedAt) >= SLACK_RETRY_AFTER_MS;
};

export const deliverEditionToSlack = async (day: string, log: FastifyBaseLogger) => {
  const edition = newsLog.edition(day);
  if (!edition) throw new Error(`a edição de ${day} não existe`);
  newsLog.slackAttempt(day);
  try {
    const ts = await postSlackMessage(config.news.slackChannel, slackNewsMessage(edition, config.publicUrl, newsTopics()));
    newsLog.slackDelivered(day, ts);
    log.info({ day, ts, items: edition.items.length }, "notícias: edição enviada ao Slack");
    return ts;
  } catch (error) {
    newsLog.slackFailed(day, (error as Error).message);
    throw error;
  }
};
