import { chromium } from "playwright-core";

const BASE = process.env.E2E_URL ?? "http://localhost:4000";
const PEOPLE = ["rita", "bento", "caio"];
const HEARD = 0.005;

const instrument = () => {
  const Native = window.RTCPeerConnection;
  const peers = [];
  window.RTCPeerConnection = class extends Native {
    constructor(...args) {
      super(...args);
      peers.push(this);
    }
  };
  const nativeCapture = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);
  navigator.mediaDevices.getUserMedia = async (constraints) => {
    const stream = await nativeCapture(constraints);
    if (!constraints?.audio) return stream;
    const context = new AudioContext();
    await context.resume();
    const output = context.createMediaStreamDestination();
    const voice = context.createOscillator();
    const syllables = context.createOscillator();
    const depth = context.createGain();
    const gain = context.createGain();
    voice.type = "sawtooth";
    voice.frequency.value = 170;
    syllables.frequency.value = 4;
    depth.gain.value = 0.25;
    gain.gain.value = 0.3;
    syllables.connect(depth).connect(gain.gain);
    voice.connect(gain).connect(output);
    voice.start();
    syllables.start();
    const [track] = output.stream.getAudioTracks();
    const settings = stream.getAudioTracks()[0].getSettings();
    track.getSettings = () => settings;
    return new MediaStream([track, ...stream.getVideoTracks()]);
  };
  const live = () => peers.filter((peer) => peer.connectionState !== "closed");
  window.voicesHeard = async (ms) => {
    const context = (window.listener ??= new AudioContext());
    await context.resume();
    const tracks = [...new Set(live().flatMap((peer) => peer.getReceivers()).map((receiver) => receiver.track))].filter((track) => track.kind === "audio" && track.readyState === "live");
    const taps = tracks.map((track) => {
      const source = context.createMediaStreamSource(new MediaStream([track]));
      const node = context.createAnalyser();
      source.connect(node);
      return { source, node, samples: new Float32Array(node.fftSize), peak: 0 };
    });
    const end = performance.now() + ms;
    while (performance.now() < end) {
      for (const tap of taps) {
        tap.node.getFloatTimeDomainData(tap.samples);
        tap.peak = Math.max(tap.peak, Math.sqrt(tap.samples.reduce((sum, value) => sum + value * value, 0) / tap.samples.length));
      }
      await new Promise((resolve) => setTimeout(resolve, 40));
    }
    for (const tap of taps) tap.source.disconnect();
    return taps.map((tap) => tap.peak);
  };
  window.framesDecoded = async () => {
    let frames = 0;
    for (const peer of live()) (await peer.getStats()).forEach((entry) => {
      if (entry.type === "inbound-rtp" && entry.kind === "video") frames += entry.framesDecoded ?? 0;
    });
    return frames;
  };
};

const browser = await chromium.launch({
  channel: process.env.E2E_CHANNEL ?? "chrome",
  headless: true,
  args: ["--use-fake-device-for-media-stream", "--use-fake-ui-for-media-stream", "--auto-select-desktop-capture-source=Entire screen", "--autoplay-policy=no-user-gesture-required", "--mute-audio", "--enable-gpu", ...(process.platform === "darwin" ? ["--use-angle=metal"] : [])],
});

const enter = async (name) => {
  const context = await browser.newContext({ viewport: { width: 1280, height: 800 }, permissions: ["microphone", "camera"] });
  const page = await context.newPage();
  page.setDefaultTimeout(20_000);
  await page.addInitScript(instrument);
  await page.goto(`${BASE}/auth/dev?email=${name}.e2e@example.com&client=web`);
  await page.getByTestId("join-voice").click();
  await page.getByTestId("toggle-mic").waitFor();
  return page;
};

const expectVoices = async (label, pages, expected) => {
  let heard = [];
  for (let attempt = 0; attempt < 15; attempt++) {
    heard = await Promise.all(pages.map(async (page) => (await page.evaluate(() => window.voicesHeard(1500))).filter((peak) => peak > HEARD).length));
    if (heard.every((count, index) => count === expected[index])) return console.log(`ok   ${label}: ${heard.join(", ")}`);
  }
  throw new Error(`${label}: esperava ${expected.join(", ")} vozes, veio ${heard.join(", ")}`);
};

const newFrames = async (page) => {
  const before = await page.evaluate(() => window.framesDecoded());
  await page.waitForTimeout(1500);
  return (await page.evaluate(() => window.framesDecoded())) - before;
};

const expectOnlyInside = async (label, inside, outside) => {
  for (let attempt = 0; attempt < 8; attempt++) {
    const [seen, leaked] = await Promise.all([newFrames(inside), newFrames(outside)]);
    if (leaked > 0) throw new Error(`${label}: quem está fora da bolha recebeu ${leaked} quadros`);
    if (seen > 5) return console.log(`ok   ${label}: ${seen} quadros dentro, 0 fora`);
  }
  throw new Error(`${label}: quem está na bolha não recebeu vídeo`);
};

try {
  const pages = await Promise.all(PEOPLE.map(enter));
  const [rita, bento, caio] = pages;
  await expectVoices("na sala, cada um ouve os outros dois", pages, [2, 2, 2]);

  await rita.getByRole("button", { name: /^Bento\b/ }).first().click();
  await rita.getByTestId("call-to-bubble").click();
  await bento.getByRole("alertdialog").getByRole("button", { name: "Entrar" }).click();
  await Promise.all([rita, bento].map((page) => page.getByTestId("bubble-leave").waitFor()));
  await expectVoices("na bolha, só os dois se ouvem", pages, [1, 1, 0]);

  await rita.getByTestId("toggle-mic").click();
  await expectVoices("com o microfone de Rita desligado", pages, [1, 0, 0]);
  await rita.getByTestId("toggle-mic").click();
  await expectVoices("com o microfone de Rita ligado de novo", pages, [1, 1, 0]);

  await rita.getByTestId("toggle-camera").click();
  await expectOnlyInside("câmera", bento, caio);
  await rita.getByTestId("toggle-camera").click();

  await rita.getByTestId("toggle-screen").click();
  await expectOnlyInside("tela", bento, caio);
  await rita.getByTestId("toggle-screen").click();

  await Promise.all([rita, bento].map((page) => page.getByTestId("bubble-leave").click()));
  await expectVoices("de volta à sala", pages, [2, 2, 2]);
} finally {
  await browser.close();
}
