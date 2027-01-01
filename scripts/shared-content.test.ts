import assert from "node:assert/strict";
import { test } from "node:test";
import { ATTACHMENT_MAX_BYTES, ATTACHMENTS_PER_MESSAGE } from "../packages/shared/src/index.ts";
import { receiveShared, talkAskedIn, type SharedContent } from "../apps/desktop/src/renderer/lib/shared-content.ts";

const phoneApp = () => {
  const posted: string[] = [];
  const host = Object.assign(new EventTarget(), { ReactNativeWebView: { postMessage: (message: string) => void posted.push(message) } });
  const give = (detail: unknown) => host.dispatchEvent(new CustomEvent("toolsappshared", { detail }));
  const heard: (SharedContent | "arriving" | null)[] = [];
  const stop = receiveShared((content) => heard.push(content), host);
  return { posted, give, heard, stop };
};

test("asks the app, says that something is arriving once, and joins the pieces of each file", async () => {
  const { posted, give, heard } = phoneApp();
  assert.deepEqual(posted, ['{"type":"tools-app-share-ready"}']);
  give({ kind: "text", text: "look at this" });
  give({ kind: "file", name: "one.txt", mime: "text/plain" });
  give({ kind: "chunk", base64: btoa("hello ") });
  give({ kind: "chunk", base64: btoa("world") });
  give({ kind: "file", name: "two.png", mime: "image/png" });
  give({ kind: "chunk", base64: btoa("picture") });
  assert.deepEqual(heard, ["arriving"]);
  give({ kind: "end" });
  const last = heard.at(-1) as SharedContent;
  assert.equal(last.text, "look at this");
  assert.deepEqual(last.files.map(({ name, type }) => [name, type]), [["one.txt", "text/plain"], ["two.png", "image/png"]]);
  assert.deepEqual(await Promise.all(last.files.map((file) => file.text())), ["hello world", "picture"]);
  give({ kind: "end" });
  assert.equal(heard.length, 2);
});

test("keeps no more of a file than the composer needs to refuse it", () => {
  const { give, heard } = phoneApp();
  const megabyte = btoa("x".repeat(1024 * 1024));
  give({ kind: "file", name: "big.bin", mime: "application/octet-stream" });
  for (let piece = 0; piece < 30; piece++) give({ kind: "chunk", base64: megabyte });
  for (let extra = 1; extra <= ATTACHMENTS_PER_MESSAGE; extra++) {
    give({ kind: "file", name: `${extra}.bin`, mime: "application/octet-stream" });
    give({ kind: "chunk", base64: megabyte });
    give({ kind: "chunk", base64: megabyte });
  }
  give({ kind: "end" });
  const { files } = heard.at(-1) as SharedContent;
  assert.equal(files[0]!.size, ATTACHMENT_MAX_BYTES + 1024 * 1024);
  assert.equal(files[1]!.size, 2 * 1024 * 1024);
  assert.equal(files[ATTACHMENTS_PER_MESSAGE]!.size, 1024 * 1024);
});

test("an empty share leaves nothing behind", () => {
  const { give, heard } = phoneApp();
  give({ kind: "end" });
  assert.deepEqual(heard, [null]);
});

test("stops hearing when it is told to", () => {
  const { give, heard, stop } = phoneApp();
  stop();
  give({ kind: "text", text: "late" });
  assert.deepEqual(heard, []);
});

test("does nothing outside a phone app", () => {
  const heard: unknown[] = [];
  receiveShared((content) => heard.push(content), new EventTarget())();
  assert.deepEqual(heard, []);
});

test("the address can name the conversation", () => {
  assert.equal(talkAskedIn("#share=7&to=general"), "general");
  assert.equal(talkAskedIn("#share&to=general"), "general");
  assert.deepEqual(["#share", "#share=7", "#share=7&to=", "#channel=general&to=news", ""].map(talkAskedIn), [null, null, null, null, null]);
});
