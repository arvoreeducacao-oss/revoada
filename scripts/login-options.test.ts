import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { isAbsolute } from "node:path";
import { fileURLToPath } from "node:url";
import { test } from "node:test";
import { emailDomain, shortEmail } from "../packages/shared/src/index.ts";

const root = fileURLToPath(new URL("..", import.meta.url));
const configWith = (env: Record<string, string>) => {
  const { PATH, HOME } = process.env;
  const script = 'import("./apps/server/src/config.ts").then(({ config }) => console.log(JSON.stringify({ domains: config.loginDomains, hint: config.loginHint, closed: config.gameSites.closedDomains, dev: config.devAuth, folders: [config.dbPath, config.avatarsDir, config.attachmentsDir], extensions: config.extensions })))';
  const run = spawnSync(process.execPath, ["--import", "tsx", "-e", script], { cwd: root, encoding: "utf8", env: { PATH, HOME, ...env } });
  return { ok: run.status === 0, error: run.stderr, ...(run.status === 0 ? JSON.parse(run.stdout) : {}) };
};

test("people from my company show without the domain", () => {
  assert.equal(emailDomain("Ana@Example.com"), "example.com");
  assert.equal(shortEmail("bia@example.com", "ana@example.com"), "bia");
  assert.equal(shortEmail("bia@example.org", "ana@example.com"), "bia@example.org");
  assert.equal(shortEmail("bia@example.com", ""), "bia@example.com");
});

test("the login screen names the domains unless the host wrote a phrase", () => {
  const plain = configWith({ REVOADA_LOGIN_DOMAINS: "Example.com, example.org" });
  assert.deepEqual([plain.domains, plain.hint, plain.closed], [["example.com", "example.org"], "Conta @example.com ou @example.org", ["example.com", "example.org"]]);
  assert.equal(configWith({ REVOADA_LOGIN_DOMAINS: "example.com", REVOADA_LOGIN_HINT: "Conta do time" }).hint, "Conta do time");
  assert.deepEqual(configWith({}).domains, []);
});

test("a server on https only starts with its own secrets", () => {
  const own = { PUBLIC_URL: "https://chat.example.com", SESSION_SECRET: "a", LIVEKIT_API_KEY: "b", LIVEKIT_API_SECRET: "c" };
  assert.equal(configWith(own).ok, true);
  assert.match(configWith({ ...own, SESSION_SECRET: "" }).error, /https: SESSION_SECRET/);
  assert.match(configWith({ ...own, LIVEKIT_API_KEY: "devkey" }).error, /https: LIVEKIT_API_KEY/);
  assert.equal(configWith({ ...own, PARROT_DEV_AUTH: "1" }).dev, false);
  assert.equal(configWith({ PARROT_DEV_AUTH: "1" }).dev, true);
});

test("files live beside the database, always at a full address", () => {
  assert.deepEqual(configWith({ DB_PATH: "/data/parrot.db" }).folders, ["/data/parrot.db", "/data/avatars", "/data/attachments"]);
  const example = configWith({ DB_PATH: "./parrot.db", AVATARS_DIR: "/photos" }).folders;
  assert.deepEqual([isAbsolute(example[0]), example[1], isAbsolute(example[2])], [true, "/photos", true]);
});

test("music is only on when the server has the key of the player", () => {
  assert.deepEqual(configWith({}).extensions, ["news", "store"]);
  assert.deepEqual(configWith({ REVOADA_EXTENSIONS: "music" }).extensions, []);
  assert.deepEqual(configWith({ MUSIC_PLAYER_TOKEN: "a" }).extensions, ["news", "music", "store"]);
  assert.deepEqual(configWith({ MUSIC_PLAYER_TOKEN: "a", REVOADA_EXTENSIONS: "news" }).extensions, ["news"]);
  assert.match(configWith({ REVOADA_EXTENSIONS: "chess" }).error, /chess/);
});
