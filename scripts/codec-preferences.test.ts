import assert from "node:assert/strict";
import { test } from "node:test";
import { preferHighProfileH264 } from "../apps/desktop/src/renderer/lib/codec-preferences.ts";

const vp8 = { mimeType: "video/VP8" };
const rtx = { mimeType: "video/rtx" };
const h264 = (profile: string) => ({ mimeType: "video/H264", sdpFmtpLine: `level-asymmetry-allowed=1;packetization-mode=1;profile-level-id=${profile}` });
const profiles = (codecs: { mimeType: string; sdpFmtpLine?: string }[]) => codecs.map((codec) => codec.sdpFmtpLine?.split("profile-level-id=")[1] ?? codec.mimeType);

test("moves high profile ahead of the other h264 profiles", () => {
  const codecs = [vp8, rtx, h264("42001f"), h264("42e01f"), h264("4d001f"), h264("640034")];
  assert.deepEqual(profiles(preferHighProfileH264(codecs)), ["video/VP8", "video/rtx", "640034", "42001f", "42e01f", "4d001f"]);
});

test("keeps the list untouched when there is no high profile", () => {
  const codecs = [vp8, h264("42001f"), h264("42e01f"), h264("4d001f")];
  assert.equal(preferHighProfileH264(codecs), codecs);
});

test("keeps codecs before h264 in place", () => {
  const codecs = [h264("42e01f"), vp8, h264("640034")];
  assert.deepEqual(profiles(preferHighProfileH264(codecs)), ["640034", "42e01f", "video/VP8"]);
});
