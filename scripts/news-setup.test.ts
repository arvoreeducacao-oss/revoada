import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import { test } from "node:test";
import { parseNewsSetup, readNewsSetup } from "../apps/server/src/news-setup.ts";
import { newsToneOf, newsTopicOf, newsTopicsInOrder, sanitizeNewsItem } from "../packages/shared/src/index.ts";

const setup = (patch: Record<string, unknown> = {}) => ({
  bot: { name: "Notícias", handle: "news" },
  topics: [{ id: "launch", label: "Lançamentos", icon: "launch", launches: true }, { id: "tech", label: "Tech", icon: "chip" }],
  feeds: [{ source: "Example", url: "https://example.com/feed", topic: "tech" }],
  ...patch,
});
const parse = (patch: Record<string, unknown> = {}, instructions = "Write the digest.") => parseNewsSetup(setup(patch), instructions);

test("the example folder is ready to use", () => {
  const example = readNewsSetup(fileURLToPath(new URL("../examples/news", import.meta.url)));
  assert.ok(example && example.feeds.length > 0 && example.instructions.length > 0);
});

test("without a folder the daily edition is off", () => {
  assert.equal(readNewsSetup(""), null);
});

test("a topic without a title uses its label", () => {
  assert.deepEqual(parse().topics[1], { id: "tech", label: "Tech", title: "Tech", icon: "chip", launches: false });
});

test("a broken setup says what is wrong", () => {
  assert.throws(() => parse({ topics: [] }), /temas/);
  assert.throws(() => parse({ topics: [{ id: "x y", label: "X", icon: "chip" }] }), /id válido/);
  assert.throws(() => parse({ topics: [{ id: "tech", label: "Tech", icon: "star" }] }), /ícone/);
  assert.throws(() => parse({ feeds: [{ source: "Example", url: "file:///etc/passwd", topic: "tech" }] }), /endereço/);
  assert.throws(() => parse({ feeds: [{ source: "Example", url: "https://example.com/feed", topic: "sports" }] }), /tema de Example/);
  assert.throws(() => parse({}, "  "), /instructions/);
  for (const maxItems of [-1, 0, 1.5, "50", null]) assert.throws(() => parse({ feeds: [{ source: "Example", url: "https://example.com/feed", topic: "tech", maxItems }] }), /maxItems/);
});

test("launches come last, and a topic that left the setup still has a name", () => {
  const { topics } = parse();
  assert.deepEqual(newsTopicsInOrder([{ topic: "launch" }, { topic: "tech" }], topics).map((topic) => topic.id), ["tech", "launch"]);
  assert.equal(newsTopicOf(topics, "sports").label, "Outras");
  assert.equal(newsToneOf(topics, "sports"), 0);
});

test("a topic id never carries markup", () => {
  assert.equal(sanitizeNewsItem({ headline: "Title", topic: '"><script>' })?.topic, "news");
  assert.equal(sanitizeNewsItem({ headline: "Title", topic: "security" })?.topic, "security");
});
