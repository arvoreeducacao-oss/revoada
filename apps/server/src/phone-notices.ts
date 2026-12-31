import { readFile } from "node:fs/promises";
import type { FastifyBaseLogger } from "fastify";
import type { Message, User } from "@parrot/shared";

const MENTION = /<@([0-9a-f-]{36})>/g;
const SAME_CHANNEL_QUIET_MS = 5 * 60_000;
const TIMEOUT_MS = 5_000;
const RETRY_WAITS_MS = [5_000, 30_000];

export type PhoneNotice = { id: string; to: string[]; title: string; body: string; url: string };
type PhoneService = { url: string; tokenFile: string };
type Log = Pick<FastifyBaseLogger, "warn">;

type Outcome = "delivered" | "refused" | "failed";

const post = async ({ url, tokenFile }: PhoneService, notice: PhoneNotice, log: Log, fetchImpl: typeof fetch): Promise<Outcome> => {
  const token = (await readFile(tokenFile, "utf8")).trim();
  const response = await fetchImpl(url, {
    method: "POST",
    headers: { "content-type": "application/json", authorization: `Bearer ${token}` },
    body: JSON.stringify(notice),
    redirect: "error",
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  await response.body?.cancel();
  if (!response.ok) log.warn({ noticeId: notice.id, status: response.status }, "phone notice refused");
  if (response.ok) return "delivered";
  return response.status < 500 && response.status !== 429 ? "refused" : "failed";
};

export const deliverPhoneNotice = async (service: PhoneService, notice: PhoneNotice, log: Log, fetchImpl: typeof fetch = fetch, waits = RETRY_WAITS_MS) => {
  for (const pause of [...waits, null]) {
    const outcome = await post(service, notice, log, fetchImpl).catch((error: Error): Outcome => {
      log.warn({ noticeId: notice.id, reason: error.name }, "phone notice failed");
      return "failed";
    });
    if (outcome !== "failed" || pause === null) return outcome === "delivered";
    await new Promise((resolve) => setTimeout(resolve, pause));
  }
  return false;
};

export const phoneSender = (service: PhoneService, log: Log) => (service.url && service.tokenFile ? (notice: PhoneNotice) => deliverPhoneNotice(service, notice, log) : null);

type MentionNotices = {
  userById: (id: string) => User | null | undefined;
  isOnline: (userId: string) => boolean;
  isDoNotDisturb: (user: User) => boolean;
  linkTo: (channelId: string) => string;
  send: ((notice: PhoneNotice) => Promise<boolean>) | null;
  now?: () => number;
};

export const mentionNotices = ({ userById, isOnline, isDoNotDisturb, linkTo, send, now = Date.now }: MentionNotices) => {
  const toldAt = new Map<string, number>();
  const wantsToHear = (user: User, message: Message) => {
    if (user.isBot || user.id === message.author.id || isDoNotDisturb(user) || isOnline(user.id)) return false;
    const last = toldAt.get(`${user.id}:${message.channelId}`);
    return last === undefined || now() - last >= SAME_CHANNEL_QUIET_MS;
  };
  return (message: Message) => {
    if (!send || message.author.isBot) return;
    const mentioned = new Set([...message.content.matchAll(MENTION)].map(([, id]) => id!));
    const people = [...mentioned].map(userById).filter((user): user is User => Boolean(user && wantsToHear(user, message)));
    if (people.length === 0) return;
    const at = now();
    const keys = people.map((user) => `${user.id}:${message.channelId}`);
    for (const key of keys) toldAt.set(key, at);
    const forget = () => {
      for (const key of keys) if (toldAt.get(key) === at) toldAt.delete(key);
    };
    send({
      id: `mention-${message.id}`,
      to: people.map((user) => user.email),
      title: "Mencionaram você na Revoada",
      body: "Abra a conversa para ver a mensagem.",
      url: linkTo(message.channelId),
    }).then((delivered) => delivered || forget(), forget);
  };
};
