import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { test } from "node:test";
import { accountFrom, isFromAnotherSite, registerAppLogin } from "../apps/server/src/app-login.ts";

const Fastify = createRequire(new URL("../apps/server/package.json", import.meta.url))("fastify");

const NOW = 1_800_000_000_000;
const DOMAINS = ["example.com", "example.org"];
const payload = (over = {}) => ({ iss: "https://accounts.google.com", aud: "app", sub: "42", email: "ana@example.com", email_verified: true, hd: "example.com", name: "Ana Lima", iat: NOW / 1000 - 30, exp: NOW / 1000 + 3000, ...over });

const serverWith = (over = {}) => {
  const seen: { credential: string; clientIds: string[] }[] = [];
  const app = Fastify();
  registerAppLogin(app, {
    clientIds: ["app-android", "app-ios"],
    loginDomains: DOMAINS,
    verify: async (credential: string, clientIds: string[]) => {
      seen.push({ credential, clientIds });
      if (credential !== "good") throw new Error("wrong signature");
      return payload();
    },
    signIn: (reply: { redirect: (url: string) => unknown }, account: { sub: string }) => reply.redirect(`/#token=for-${account.sub}`),
    now: () => NOW,
    ...over,
  });
  const post = (body: string, headers = {}) => app.inject({ method: "POST", url: "/auth/app", payload: body, headers: { host: "chat.example.com", "content-type": "application/x-www-form-urlencoded", ...headers } });
  return { post, seen };
};

test("the phone app trades a Google token for a web session", async () => {
  const { post, seen } = serverWith();
  const response = await post("credential=good&return_to=%2F", { "sec-fetch-site": "none", origin: "null" });
  assert.equal(response.statusCode, 302);
  assert.equal(response.headers.location, "/#token=for-42");
  assert.equal(response.headers["cache-control"], "no-store");
  assert.deepEqual(seen, [{ credential: "good", clientIds: ["app-android", "app-ios"] }]);
});

test("a token that Google did not sign for the app is refused", async () => {
  const { post } = serverWith();
  assert.equal((await post("credential=bad")).statusCode, 401);
  assert.equal((await post("return_to=%2F")).statusCode, 400);
  assert.equal((await post("credential=good&credential=bad")).statusCode, 401);
});

test("the door stays closed while no app client is configured", async () => {
  const { post, seen } = serverWith({ clientIds: [] });
  assert.equal((await post("credential=good")).statusCode, 503);
  assert.equal(seen.length, 0);
});

test("a form on another site cannot sign anyone in", async () => {
  const { post, seen } = serverWith();
  assert.equal((await post("credential=good", { "sec-fetch-site": "cross-site" })).statusCode, 403);
  assert.equal((await post("credential=good", { origin: "https://evil.example.net" })).statusCode, 403);
  assert.equal(seen.length, 0);
  assert.equal(isFromAnotherSite("same-origin", undefined, "chat.example.com"), false);
  assert.equal(isFromAnotherSite(undefined, "https://chat.example.com", "chat.example.com"), false);
  assert.equal(isFromAnotherSite(undefined, "null", "chat.example.com"), true);
  assert.equal(isFromAnotherSite(undefined, undefined, "chat.example.com"), false);
});

test("only a fresh token of a company account becomes an account", () => {
  assert.deepEqual(accountFrom(payload() as never, DOMAINS, NOW), { sub: "42", email: "ana@example.com", name: "Ana Lima", picture: undefined });
  assert.ok(accountFrom(payload({ email: "ana@example.org", hd: "example.org" }) as never, DOMAINS, NOW));
  for (const over of [{ email_verified: false }, { hd: undefined }, { hd: "evil.net" }, { email: "ana@evil.net" }, { email: "ana@example.com.evil.net" }, { iat: NOW / 1000 - 601 }]) {
    assert.equal(accountFrom(payload(over) as never, DOMAINS, NOW), null);
  }
  assert.equal(accountFrom(undefined, DOMAINS, NOW), null);
});
