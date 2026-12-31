import assert from "node:assert/strict";
import { test } from "node:test";
import { legacyRedirect, toPublicUrl, webLoginTarget } from "../apps/server/src/legacy-host.ts";

const options = { publicUrl: "https://new.example.com", legacyHosts: ["old.example.com"] };
const page = (over: Partial<Parameters<typeof legacyRedirect>[0]> = {}) => ({ method: "GET", host: "old.example.com", url: "/", dest: "document", accept: "text/html", ...over });

test("a page opened on the old address goes to the same page on the new one", () => {
  assert.equal(legacyRedirect(page(), options), "https://new.example.com/");
  assert.equal(legacyRedirect(page({ url: "/news?dia=2026-12-22" }), options), "https://new.example.com/news?dia=2026-12-22");
  assert.equal(legacyRedirect(page({ host: "OLD.example.com" }), options), "https://new.example.com/");
  assert.equal(legacyRedirect(page({ url: "//evil.example.org" }), options), "https://new.example.com//evil.example.org");
});

test("a browser without fetch metadata is recognised by the accept header", () => {
  assert.equal(legacyRedirect(page({ dest: undefined }), options), "https://new.example.com/");
  assert.equal(legacyRedirect(page({ dest: undefined, accept: "*/*" }), options), null);
  assert.equal(legacyRedirect(page({ dest: undefined, accept: undefined }), options), null);
});

test("installed apps keep talking to the old address", () => {
  assert.equal(legacyRedirect(page({ url: "/channels", dest: "empty", accept: "*/*" }), options), null);
  assert.equal(legacyRedirect(page({ url: "/avatars/a.png", dest: "image" }), options), null);
  assert.equal(legacyRedirect(page({ url: "/uploads", method: "POST" }), options), null);
  assert.equal(legacyRedirect(page({ url: "/ws?token=x", dest: "websocket", accept: undefined }), options), null);
  assert.equal(legacyRedirect(page({ url: "/auth/google" }), options), null);
});

test("a web login that ends on the old address lands on the new one", () => {
  assert.equal(webLoginTarget("old.example.com", "abc", options), "https://new.example.com/#token=abc");
  assert.equal(webLoginTarget("new.example.com", "abc", options), "/#token=abc");
  assert.equal(webLoginTarget("localhost:4000", "abc", { ...options, legacyHosts: [] }), "/#token=abc");
});

test("the new address never redirects", () => {
  assert.equal(legacyRedirect(page({ host: "new.example.com" }), options), null);
  assert.equal(legacyRedirect(page(), { ...options, legacyHosts: [] }), null);
});

test("pictures saved with the old address come from the new one", () => {
  assert.equal(toPublicUrl("https://old.example.com/avatars/a.png", options), "https://new.example.com/avatars/a.png");
  assert.equal(toPublicUrl("https://old.example.com.evil.org/a.png", options), "https://old.example.com.evil.org/a.png");
  assert.equal(toPublicUrl("https://lh3.googleusercontent.com/a", options), "https://lh3.googleusercontent.com/a");
  assert.equal(toPublicUrl(null, options), null);
});
