import assert from "node:assert/strict";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { deliverPhoneNotice, mentionNotices, phoneSender, type PhoneNotice } from "../apps/server/src/phone-notices.ts";
import { channelIdFromHash, channelLink } from "../packages/shared/src/channel-link.ts";

const ANA = "aaaaaaaa-0000-4000-8000-000000000001";
const BIA = "bbbbbbbb-0000-4000-8000-000000000002";
const CAU = "cccccccc-0000-4000-8000-000000000003";
const BOT = "dddddddd-0000-4000-8000-000000000004";
const CHANNEL = "eeeeeeee-0000-4000-8000-000000000005";

const person = (id: string, email: string, over = {}) => ({ id, email, name: email, isBot: false, status: "online", ...over });

const roomWith = (over: Record<string, object> = {}, online: string[] = []) => {
  const people: Record<string, object> = {
    [ANA]: person(ANA, "ana@example.com", over[ANA]),
    [BIA]: person(BIA, "bia@example.com", over[BIA]),
    [CAU]: person(CAU, "cau@example.com", over[CAU]),
    [BOT]: person(BOT, "bot@example.com", { isBot: true }),
  };
  const sent: PhoneNotice[] = [];
  const clock = { at: 1_800_000_000_000 };
  const service = { up: true };
  let count = 0;
  const notice = mentionNotices({
    userById: (id) => people[id] as never,
    isOnline: (id) => online.includes(id),
    isDoNotDisturb: ({ status }) => status === "dnd",
    linkTo: (channelId) => channelLink("https://chat.example.com", channelId),
    send: async (item) => {
      sent.push(item);
      return service.up;
    },
    now: () => clock.at,
  });
  const say = (authorId: string, content: string, channelId = CHANNEL) => notice({ id: `m${++count}`, channelId, author: people[authorId], content } as never);
  return { sent, say, clock, service };
};

test("a person who is away hears about a mention, without the text, the channel or the author", () => {
  const { sent, say } = roomWith();
  say(ANA, `<@${BIA}> a nota da Escola Azul saiu`);
  assert.deepEqual(sent, [
    {
      id: "mention-m1",
      to: ["bia@example.com"],
      title: "Mencionaram você na Revoada",
      body: "Abra a conversa para ver a mensagem.",
      url: `https://chat.example.com/#channel=${CHANNEL}`,
    },
  ]);
});

test("one message that mentions two people sends one notice for both", () => {
  const { sent, say } = roomWith();
  say(ANA, `<@${BIA}> e <@${CAU}>, e de novo <@${BIA}>`);
  assert.deepEqual(sent.map(({ to }) => to), [["bia@example.com", "cau@example.com"]]);
});

test("stays quiet for who is connected, in do not disturb, a bot, the author, or a mention of everyone", () => {
  const { sent, say } = roomWith({ [CAU]: { status: "dnd" } }, [BIA]);
  say(ANA, `<@${BIA}> <@${CAU}> <@${BOT}> <@${ANA}> @todos @aqui`);
  say(BOT, `<@${ANA}> sua música começou`);
  assert.deepEqual(sent, []);
});

test("an away or invisible person without a connection still hears", () => {
  const { sent, say } = roomWith({ [BIA]: { status: "idle" }, [CAU]: { status: "invisible" } });
  say(ANA, `<@${BIA}> <@${CAU}>`);
  assert.equal(sent[0]?.to.length, 2);
});

test("mentions in the same channel wait 5 minutes, and another channel does not", () => {
  const { sent, say, clock } = roomWith();
  say(ANA, `<@${BIA}> oi`);
  clock.at += 4 * 60_000;
  say(ANA, `<@${BIA}> oi de novo`);
  say(ANA, `<@${BIA}> aqui também`, CAU);
  clock.at += 60_000;
  say(ANA, `<@${BIA}> e agora`);
  assert.deepEqual(sent.map(({ id }) => id), ["mention-m1", "mention-m3", "mention-m4"]);
});

test("a mention that never reached the service does not silence the next one", async () => {
  const { sent, say, service } = roomWith();
  service.up = false;
  say(ANA, `<@${BIA}> oi`);
  await new Promise((resolve) => setImmediate(resolve));
  service.up = true;
  say(ANA, `<@${BIA}> oi de novo`);
  await new Promise((resolve) => setImmediate(resolve));
  say(ANA, `<@${BIA}> mais uma`);
  assert.deepEqual(sent.map(({ id }) => id), ["mention-m1", "mention-m2"]);
});

test("the link opens the channel, and any other hash is ignored", () => {
  assert.equal(channelIdFromHash(new URL(channelLink("https://chat.example.com", CHANNEL)).hash), CHANNEL);
  assert.equal(channelIdFromHash("#token=abc"), null);
  assert.equal(channelIdFromHash(`#channel=${CHANNEL}<script>`), null);
});

const NOTICE: PhoneNotice = { id: "mention-m1", to: ["bia@example.com"], title: "Título", body: "Texto", url: "https://chat.example.com/" };
const quietLog = { warn: () => undefined } as never;

const serviceWith = (...statuses: number[]) => {
  const tokenFile = join(mkdtempSync(join(tmpdir(), "phone-")), "token");
  writeFileSync(tokenFile, "pod-token\n");
  const calls: { url: string; init: RequestInit }[] = [];
  const fetchImpl = (async (url: string, init: RequestInit) => {
    calls.push({ url, init });
    const status = statuses.shift();
    if (!status) throw new TypeError("fetch failed");
    return new Response(null, { status });
  }) as unknown as typeof fetch;
  return { service: { url: "http://phones.internal/v1/notices", tokenFile }, calls, fetchImpl };
};

test("the notice goes out with the token of the pod and is tried again when the service is out", async () => {
  const { service, calls, fetchImpl } = serviceWith(503, 202);
  assert.equal(await deliverPhoneNotice(service, NOTICE, quietLog, fetchImpl, [0, 0]), true);
  assert.equal(calls.length, 2);
  assert.equal((calls[0]?.init.headers as Record<string, string>).authorization, "Bearer pod-token");
  assert.deepEqual(JSON.parse(String(calls[0]?.init.body)), NOTICE);
});

test("a refusal is not tried again, and a service that never answers is given up", async () => {
  const refused = serviceWith(403, 202);
  assert.equal(await deliverPhoneNotice(refused.service, NOTICE, quietLog, refused.fetchImpl, [0, 0]), false);
  assert.equal(refused.calls.length, 1);
  const down = serviceWith();
  assert.equal(await deliverPhoneNotice(down.service, NOTICE, quietLog, down.fetchImpl, [0, 0]), false);
  assert.equal(down.calls.length, 3);
});

test("without an address or a token file nothing is sent", () => {
  assert.equal(phoneSender({ url: "", tokenFile: "/token" }, quietLog), null);
  assert.equal(phoneSender({ url: "http://phones.internal", tokenFile: "" }, quietLog), null);
  mentionNotices({ userById: () => assert.fail("looked up a person"), isOnline: () => false, isDoNotDisturb: () => false, linkTo: String, send: null })({ author: { isBot: false }, content: `<@${ANA}>` } as never);
});
