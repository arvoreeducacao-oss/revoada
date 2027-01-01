import assert from "node:assert/strict";
import { test } from "node:test";
import { createRecentsTeller, recentTalks, type ShareTalk } from "../apps/desktop/src/renderer/lib/share-talks.ts";

const talk = (id: string, more: Partial<ShareTalk["channel"]> = {}): ShareTalk => ({ name: id, channel: { id, name: id, kind: "text", position: 0, userLimit: null, ...more } });

test("the app hears the conversations that stay, with the time of the last message it knows", () => {
  const bubble = { bubble: {} } as Partial<ShareTalk["channel"]>;
  const messages = { general: [{ createdAt: "2027-01-04T10:00:00.000Z" }, { createdAt: "2027-01-04T10:05:00.000Z" }], ideas: [] };
  assert.deepEqual(recentTalks([talk("room", { kind: "voice" }), talk("general"), talk("ideas"), talk("corner", { kind: "voice", ...bubble })], messages), [
    { id: "room", title: "room" },
    { id: "general", title: "general", at: Date.parse("2027-01-04T10:05:00.000Z") },
    { id: "ideas", title: "ideas" },
  ]);
});

test("the same list is said once, and a browser hears nothing", () => {
  const posted: string[] = [];
  const tell = createRecentsTeller({ ReactNativeWebView: { postMessage: (message) => void posted.push(message) } });
  tell([{ id: "general", title: "general" }]);
  tell([{ id: "general", title: "general" }]);
  tell([]);
  assert.deepEqual(posted, ['{"type":"tools-app-recents","items":[{"id":"general","title":"general"}]}', '{"type":"tools-app-recents","items":[]}']);
  createRecentsTeller({})([]);
});
