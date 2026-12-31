import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, test } from "node:test";
import type { Installers } from "../packages/shared/src/index.ts";

const house = mkdtempSync(join(tmpdir(), "revoada-installers-"));
const folder = join(house, "installers");
const feed = (files: string[]) => `version: 1.4.0\nfiles:\n${files.map((file) => `  - url: ${file}\n    sha512: abc\n    size: 3\n`).join("")}path: ${files[0]}\n`;
mkdirSync(folder);
writeFileSync(join(folder, "latest-mac.yml"), feed(["parrot-1.4.0-mac-x64.zip", "parrot-1.4.0-mac-arm64.dmg", "parrot-1.4.0-mac-x64.dmg"]));
writeFileSync(join(folder, "latest-linux.yml"), feed(["parrot-1.4.0-linux-x86_64.AppImage"]));
for (const file of ["parrot-1.3.9-mac-arm64.dmg", "parrot-1.4.0-mac-arm64.dmg", "parrot-1.4.0-linux-x86_64.AppImage", "notes.txt"]) writeFileSync(join(folder, file), "abcdef");
writeFileSync(join(house, "secret.dmg"), "outside");

Object.assign(process.env, { DB_PATH: join(house, "test.db"), REVOADA_INSTALLERS_DIR: folder });
const { registerInstallerRoutes } = await import("../apps/server/src/installers.ts");
const { sessions, users } = await import("../apps/server/src/db.ts");
const Fastify = createRequire(new URL("../apps/server/package.json", import.meta.url))("fastify") as typeof import("fastify").default;
const app = Fastify();
await registerInstallerRoutes(app);
after(() => app.close());

sessions.create(users.upsertFromGoogle({ sub: "ana", email: "ana@example.com", name: "Ana" }).id, "ana-session");
const signedIn = { authorization: "Bearer ana-session" };
const get = (url: string, headers: Record<string, string> = {}) => app.inject({ url, headers });

test("only who is signed in sees the installers", async () => {
  assert.equal((await get("/installers")).statusCode, 401);
  const { version, files } = (await get("/installers", signedIn)).json<Installers>();
  assert.equal(version, "1.4.0");
  assert.deepEqual(files.map((file) => [file.target, file.size]), [["mac-arm64", 6], ["linux-appimage", 6]]);
});

test("the link opens one file for a while, without the session", async () => {
  const { files } = (await get("/installers", signedIn)).json<Installers>();
  const link = files[0]!.url;
  const opened = await get(link);
  assert.deepEqual([opened.statusCode, opened.body, opened.headers["content-disposition"], opened.headers["cache-control"]], [200, "abcdef", "attachment", "private, no-store"]);
  const ticket = link.split("ticket=")[1]!;
  assert.equal((await get(`/installers/files/parrot-1.3.9-mac-arm64.dmg?ticket=${ticket}`)).statusCode, 401);
  assert.equal((await get(`/installers/files/parrot-1.4.0-mac-arm64.dmg?ticket=${ticket.replace(/^\d/, "9")}`)).statusCode, 401);
  assert.equal((await get("/installers/files/parrot-1.4.0-mac-arm64.dmg")).statusCode, 401);
  const now = Date.now;
  Date.now = () => now() + 11 * 60 * 1000;
  try {
    assert.equal((await get(link)).statusCode, 401);
  } finally {
    Date.now = now;
  }
});

test("the installed app reads the feed and pieces of a file with its session", async () => {
  assert.equal((await get("/installers/files/latest-mac.yml")).statusCode, 401);
  assert.match((await get("/installers/files/latest-mac.yml?noCache=1", signedIn)).body, /^version: 1\.4\.0/);
  const piece = await get("/installers/files/parrot-1.4.0-mac-arm64.dmg", { ...signedIn, range: "bytes=1-3" });
  assert.deepEqual([piece.statusCode, piece.body], [206, "bcd"]);
});

test("nothing else in the folder or around it opens", async () => {
  for (const file of ["notes.txt", "..%2Fsecret.dmg", "%2e%2e/secret.dmg", "sub%2Fparrot-1.4.0-mac-arm64.dmg", ""]) assert.equal((await get(`/installers/files/${file}`, signedIn)).statusCode, 404, file);
});
