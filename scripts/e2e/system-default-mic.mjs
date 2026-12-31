import { createRequire } from "node:module";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { chromium } from "playwright-core";

const root = resolve(import.meta.dirname, "../..");
const viteRequire = createRequire(createRequire(join(root, "apps/desktop/package.json")).resolve("vite"));
const { build } = viteRequire("esbuild");

const check = (label, ok, detail) => {
  console.log(`${ok ? "OK    " : "FAILED"} ${label} · ${JSON.stringify(detail)}`);
  if (!ok) process.exitCode = 1;
};

const bundle = await build({
  stdin: {
    contents: `
      import { deviceLabel, physicalDevices, refreshDevices, startMicMeter } from "./devices";
      import { Room } from "livekit-client";
      window.probe = { Room, deviceLabel, physicalDevices, refreshDevices, startMicMeter };
    `,
    resolveDir: resolve(root, "apps/desktop/src/renderer/lib"),
    loader: "ts",
  },
  bundle: true,
  format: "iife",
  write: false,
});

const server = createServer((request, response) => {
  const script = request.url === "/probe.js";
  response.setHeader("content-type", script ? "text/javascript" : "text/html");
  response.end(script ? bundle.outputFiles[0].text : "<!doctype html><script src=/probe.js></script>");
});
await new Promise((listening) => server.listen(0, "127.0.0.1", listening));
const origin = `http://127.0.0.1:${server.address().port}`;

const preferredMic = "Fake Audio Input 2";
const profile = mkdtempSync(join(tmpdir(), "revoada-mic-"));
mkdirSync(join(profile, "Default"), { recursive: true });
writeFileSync(join(profile, "Default/Preferences"), JSON.stringify({ media: { audio_input: { user_preference_ranking: [preferredMic, "Fake Default Audio Input"] } } }));

const context = await chromium.launchPersistentContext(profile, {
  channel: process.env.BROWSER_CHANNEL ?? "msedge",
  headless: true,
  args: ["--use-fake-device-for-media-stream=device-count=2", "--use-fake-ui-for-media-stream"],
});

try {
  await context.grantPermissions(["microphone", "camera"], { origin });
  const page = await context.newPage();
  await page.goto(origin);

  const result = await page.evaluate(async (preferred) => {
    const { Room, deviceLabel, physicalDevices, refreshDevices, startMicMeter } = window.probe;
    const settle = () => new Promise((done) => setTimeout(done, 500));
    const media = navigator.mediaDevices;
    const enumerate = media.enumerateDevices.bind(media);
    const opened = [];
    const getUserMedia = media.getUserMedia.bind(media);
    media.getUserMedia = async (constraints) => {
      const stream = await getUserMedia(constraints);
      opened.push(stream.getAudioTracks()[0]?.label);
      return stream;
    };

    const everything = await enumerate();
    const phone = everything.find((d) => d.kind === "audioinput" && d.label === preferred);
    const camera = everything.filter((d) => d.kind === "videoinput").at(-1);
    const announce = async (devices) => {
      media.enumerateDevices = async () => devices;
      media.dispatchEvent(new Event("devicechange"));
      await settle();
    };
    const away = everything.filter((d) => d !== phone && d !== camera);

    media.enumerateDevices = async () => away;
    await refreshDevices(false);
    const room = new Room();
    const switches = [];
    room.on("activeDeviceChanged", (kind, id) => switches.push([kind, id === phone.deviceId ? "phone" : id]));
    await room.constructor.getLocalDevices(undefined, false);
    await announce([phone, ...everything.filter((d) => d !== phone)]);

    const { next } = await refreshDevices(false);
    const meter = await startMicMeter(undefined, () => undefined);
    meter.stop();
    return {
      order: everything.filter((d) => d.kind === "audioinput").map((d) => d.label),
      active: room.getActiveDevice("audioinput") === phone.deviceId ? "phone" : room.getActiveDevice("audioinput"),
      switches,
      listedMics: physicalDevices(next.audioinput).map((d) => d.label),
      listedCameras: next.videoinput.map((d) => d.label),
      phoneCamera: camera.label,
      label: deviceLabel("audioinput", null),
      meterOpened: opened.at(-1),
    };
  }, preferredMic);

  console.log(JSON.stringify(result, null, 2));
  check("the browser puts its own favourite mic before the system default", result.order[0] === preferredMic, result.order);
  check("a mic that shows up does not replace the system default", result.active === "default" && result.switches.length === 0, { active: result.active, switches: result.switches });
  check("the mic that showed up is listed as an option", result.listedMics.includes(preferredMic), result.listedMics);
  check("the camera that showed up is listed as an option", result.listedCameras.includes(result.phoneCamera), result.listedCameras);
  check("the mic test opens the system default", result.meterOpened !== preferredMic, result.meterOpened);
} finally {
  await context.close();
  server.close();
  rmSync(profile, { recursive: true, force: true });
}
