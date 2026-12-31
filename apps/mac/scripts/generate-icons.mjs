#!/usr/bin/env node
import { readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "../../..");
const fromDesktop = createRequire(resolve(root, "apps/desktop/package.json"));
const phosphorDir = resolve(dirname(fromDesktop.resolve("@phosphor-icons/react")), "defs");
const output = resolve(root, "apps/mac/Sources/Parrot/UI/IconPaths.swift");

const ICONS = {
  microphone: "Microphone",
  microphoneMute: "MicrophoneSlash",
  headset: "Headphones",
  headsetDeafen: "EarSlash",
  camera: "VideoCamera",
  cameraOff: "VideoCameraSlash",
  screenshare: "MonitorArrowUp",
  screenshareStop: "MonitorArrowUp",
  disconnect: "PhoneDisconnect",
  speaker: "SpeakerHigh",
  speakerQuiet: "SpeakerLow",
  person: "User",
  close: "X",
  logout: "SignOut",
  chevronDown: "CaretDown",
  plus: "Plus",
  attachment: "Plus",
  music: "MusicNotes",
  overflowMenu: "DotsThree",
  search: "MagnifyingGlass",
  download: "DownloadSimple",
  settings: "GearSix",
  memberList: "Users",
  emojiSmile: "Smiley",
  addReaction: "SmileyWink",
  ping: "CellSignalFull",
  channelText: "Hash",
  channelVoice: "SpeakerHigh",
  edit: "PencilSimple",
  reply: "ArrowBendUpLeft",
  copy: "Copy",
  trash: "Trash",
  arrowLeft: "ArrowLeft",
  arrowRight: "ArrowRight",
  arrowUp: "ArrowUp",
  palette: "Palette",
  info: "Info",
  bell: "Bell",
  file: "File",
  noiseSuppression: "Waveform",
  noiseSuppressionOff: "WaveformSlash",
  messagesTab: "ChatCircle",
  pictures: "Image",
  play: "Play",
  pause: "Pause",
  stop: "Stop",
  replay: "ArrowCounterClockwise",
  thumbsDown: "ThumbsDown",
  help: "Question",
  hash: "Hash",
  speakerHigh: "SpeakerHigh",
  keyboard: "Keyboard",
  star: "Star",
  clock: "Clock",
  listBullets: "ListBullets",
  signIn: "SignIn",
  check: "Check",
  power: "Power",
  appWindow: "AppWindow",
  handPointing: "HandPointing",
  arrowUUpLeft: "ArrowUUpLeft",
  warning: "Warning",
  monitor: "Monitor",
  command: "Command",
};

const icons = Object.entries(ICONS).map(([name, glyph]) => {
  const source = readFileSync(resolve(phosphorDir, `${glyph}.es.js`), "utf8");
  const start = source.indexOf('"bold"');
  if (start < 0) throw new Error(`no bold weight for ${glyph}`);
  const next = source.indexOf("\n  [", start);
  const block = source.slice(start, next < 0 ? undefined : next);
  if (/createElement\(\s*"(?!path)/.test(block)) throw new Error(`${glyph} uses a non-path element`);
  const paths = [...block.matchAll(/d: "([^"]+)"/g)].map((path) => ({ d: path[1], evenOdd: false }));
  if (paths.length === 0) throw new Error(`no paths for ${glyph}`);
  return { name, box: 256, mirrored: false, paths };
});

const lines = [
  "import CoreGraphics",
  "",
  "struct IconGlyph {",
  "    struct Segment {",
  "        let data: String",
  "        let evenOdd: Bool",
  "    }",
  "",
  "    let box: CGFloat",
  "    let mirrored: Bool",
  "    let segments: [Segment]",
  "}",
  "",
  "enum Icon: String, CaseIterable {",
  ...icons.map((icon) => `    case ${icon.name}`),
  "",
  "    var glyph: IconGlyph {",
  "        switch self {",
  ...icons.map((icon) => {
    const segments = icon.paths.map((path) => `.init(data: "${path.d}", evenOdd: ${path.evenOdd})`).join(", ");
    return `        case .${icon.name}: IconGlyph(box: ${icon.box}, mirrored: ${icon.mirrored}, segments: [${segments}])`;
  }),
  "        }",
  "    }",
  "}",
  "",
];

writeFileSync(output, lines.join("\n"));
console.log(`${icons.length} icons -> ${output}`);
