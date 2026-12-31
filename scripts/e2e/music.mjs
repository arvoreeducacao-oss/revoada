import { spawn } from "node:child_process";
import { mkdirSync, rmSync } from "node:fs";
import { resolve } from "node:path";
import WebSocket from "ws";

const root = resolve(import.meta.dirname, "../..");
const dir = "/tmp/parrot-e2e/music";
const PLAYER = "chave-do-teste";

let failures = 0;
const ok = (label, cond, extra = "") => {
  if (!cond) failures++;
  console.log(`${cond ? "ok " : "FALHOU"} ${label}${extra ? ` — ${extra}` : ""}`);
};
const pause = (ms = 300) => new Promise((done) => setTimeout(done, ms));

const portBusy = (port) => fetch(`http://127.0.0.1:${port}/`).then(() => true).catch(() => false);
const freePort = async () => {
  for (let port = 4321; port < 4341; port++) if (!(await portBusy(port))) return port;
  throw new Error("nenhuma porta livre entre 4321 e 4340");
};

rmSync(dir, { recursive: true, force: true });
mkdirSync(dir, { recursive: true });
const port = await freePort();
const base = `http://127.0.0.1:${port}`;
const server = spawn(resolve(root, "node_modules/.bin/tsx"), ["src/index.ts"], {
  cwd: resolve(root, "apps/server"),
  env: { ...process.env, PORT: String(port), DB_PATH: `${dir}/parrot.db`, PARROT_DEV_AUTH: "1", REVOADA_EXTENSIONS: "music", MUSIC_PLAYER_TOKEN: PLAYER },
  stdio: ["ignore", "ignore", "pipe"],
});
server.stderr.on("data", (data) => {
  if (String(data).includes("Error")) process.stderr.write(`[servidor] ${data}`);
});
for (let i = 0; i < 100 && !(await portBusy(port)); i++) await pause(250);
console.log("servidor de teste em", base);

const open = async (path, token) => {
  const socket = new WebSocket(`${base.replace("http", "ws")}${path}`, { headers: { authorization: `Bearer ${token}` } });
  const heard = [];
  socket.on("message", (raw) => heard.push(JSON.parse(raw)));
  const closed = new Promise((done) => socket.on("close", (code) => done(code)));
  await new Promise((done, fail) => socket.on("open", done).on("error", fail));
  await pause();
  return { heard, closed, send: (message) => socket.send(JSON.stringify(message)), close: () => socket.close() };
};

const TRACK = { title: "Tim Maia - Gostava Tanto de Você", url: "https://youtu.be/vc6vs-l5dkc", thumbUrl: null, durationMs: 186_000, by: "Ana", radio: false, source: "YouTube" };
const stageOf = (patch = {}) => ({
  player: { kind: "player", track: TRACK, state: "playing", positionMs: 12_000, at: new Date().toISOString(), radio: false, queueLength: 0, seekable: true, actions: [{ id: "pause", label: "Pausar", icon: "pause" }, { id: "back10", label: "Voltar 10s", icon: "back10" }], ...patch },
  queue: [],
  radio: false,
  listening: true,
  searching: "",
  lastAct: "",
  actions: [],
});

try {
  const login = await fetch(`${base}/auth/dev?client=web&email=ana.teste@example.com`, { redirect: "manual" });
  const token = (login.headers.get("location") ?? "").split("#token=")[1];
  const call = async (path, body) => {
    const res = await fetch(`${base}${path}`, { method: body ? "POST" : "GET", headers: { "content-type": "application/json", authorization: `Bearer ${token}` }, body: body && JSON.stringify(body) });
    return { status: res.status, body: await res.json().catch(() => null) };
  };
  const channels = (await call("/channels")).body;
  const voice = channels.find((channel) => channel.kind === "voice");
  const general = channels.find((channel) => channel.kind === "text");
  const act = (actionId) => call(`/voice/${voice.id}/stage/actions`, { actionId });
  const ask = (query) => call("/music/ask", { query });

  const ana = await open("/ws", token);
  ok("fora da sala, o pedido é recusado", (await ask("azul")).status === 409);
  ana.send({ type: "voiceState", channelId: voice.id, muted: true, deafened: false, camera: false, screen: false, handRaised: false });
  await pause();
  ok("sem o tocador, a música está fora do ar", (await ask("azul")).status === 503);

  const stranger = await open("/music/player", token);
  ok("a sessão de uma pessoa não vira tocador", (await stranger.closed) === 4001);

  const player = await open("/music/player", PLAYER);
  const last = (heard, type) => heard.filter((event) => event.type === type).at(-1);
  ok("pedido sem nome é recusado", (await ask("  ")).status === 400);
  ok("pedido chega no tocador", (await ask("azul da cor do mar")).status === 200);
  await pause();
  const asked = last(player.heard, "play");
  ok("com a sala, a permissão e quem pediu", asked?.query === "azul da cor do mar" && asked.room.channelId === voice.id && Boolean(asked.room.token) && asked.by.name.startsWith("Ana"));

  player.send({ type: "room", channelId: voice.id });
  player.send({ type: "stage", channelId: voice.id, stage: stageOf() });
  await pause();
  ok("a sala vê o que toca", last(ana.heard, "stage")?.stage?.player?.track.title === TRACK.title);

  const cases = [["seek:93000", 200], ["back10", 200], ["seek:186000", 200], ["seek:abc", 404], ["seek:-5000", 404], ["explode", 404]];
  for (const [actionId, want] of cases) {
    const { status } = await act(actionId);
    ok(`botão ${actionId}`, status === want, `status ${status}, esperado ${want}`);
  }
  await pause();
  const acts = player.heard.filter((event) => event.type === "act").map((event) => event.act).join("|");
  ok("o tocador ouviu só o que foi aceito", acts === "seek:93000|back10|seek:186000", acts);

  for (const [label, patch] of [["sem duração", { track: { ...TRACK, durationMs: null } }], ["já terminou", { state: "ended" }], ["sem arrasto", { seekable: false }]]) {
    player.send({ type: "stage", channelId: voice.id, stage: stageOf(patch) });
    await pause();
    ok(`faixa ${label} recusa arrasto`, (await act("seek:5000")).status === 404);
  }

  await call(`/channels/${general.id}/messages`, { content: "!play sossego" });
  await pause();
  ok("o !play da conversa vira pedido", last(player.heard, "play")?.query === "sossego");
  ok("e a mensagem fica na conversa onde foi escrita", last(ana.heard, "message")?.message.channelId === general.id);

  player.send({ type: "notice", userId: ana.heard.find((event) => event.type === "ready").me.id, tone: "error", text: "Não achei." });
  await pause();
  ok("o recado chega em quem pediu", last(ana.heard, "musicNotice")?.text === "Não achei.");

  player.close();
  await pause();
  ok("sem o tocador, a sala fica sem música", last(ana.heard, "stage")?.stage === null);
  ana.close();
} finally {
  server.kill();
}
if (failures > 0) process.exitCode = 1;
console.log(failures > 0 ? `MÚSICA COM ${failures} FALHA(S)` : "MÚSICA OK");
