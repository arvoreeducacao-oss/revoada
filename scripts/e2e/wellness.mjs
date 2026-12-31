import { spawn } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import WebSocket from "ws";

const root = resolve(import.meta.dirname, "../..");
const PORT = Number(process.env.E2E_PORT ?? 4317);
const SERVER = `http://localhost:${PORT}`;
const MINUTE_MS = 100;
const nonce = Date.now().toString(36).slice(-4);

const work = mkdtempSync(join(tmpdir(), "revoada-wellness-"));
const server = spawn("pnpm", ["--filter", "@parrot/server", "exec", "tsx", "src/index.ts"], {
  cwd: root,
  env: { ...process.env, PORT: String(PORT), PUBLIC_URL: SERVER, DB_PATH: join(work, "parrot.db"), PARROT_DEV_AUTH: "1", PARROT_WELLNESS_MINUTE_MS: String(MINUTE_MS), WEB_DIR: work },
  stdio: ["ignore", "pipe", "pipe"],
});
server.stderr.on("data", (chunk) => process.stderr.write(chunk));

const waitForServer = async () => {
  for (let attempt = 0; attempt < 100; attempt++) {
    try {
      await fetch(`${SERVER}/health`);
      return;
    } catch {
      await new Promise((done) => setTimeout(done, 200));
    }
  }
  throw new Error("o servidor não subiu");
};

const login = async (email) => {
  const response = await fetch(`${SERVER}/auth/dev?email=${encodeURIComponent(email)}`, { redirect: "manual" });
  const token = (await response.text()).match(/token=([\w-]+)/)?.[1];
  if (!token) throw new Error(`login de ${email} não devolveu token`);
  const socket = new WebSocket(`${SERVER.replace("http", "ws")}/ws?token=${token}`);
  const events = [];
  socket.on("message", (raw) => events.push(JSON.parse(raw.toString())));
  await new Promise((done) => socket.once("open", done));
  const next = async (match, timeoutMs = 5000) => {
    const startedAt = Date.now();
    while (Date.now() - startedAt < timeoutMs) {
      const index = events.findIndex(match);
      if (index >= 0) return events.splice(index, 1)[0];
      await new Promise((done) => setTimeout(done, 20));
    }
    throw new Error(`${email} não recebeu o evento esperado`);
  };
  const ready = await next((event) => event.type === "ready");
  const http = (path, method, body) =>
    fetch(`${SERVER}${path}`, { method, headers: { authorization: `Bearer ${token}`, ...(body ? { "content-type": "application/json" } : {}) }, body: body ? JSON.stringify(body) : undefined }).then(async (r) => ({ status: r.status, body: await r.json() }));
  const join = (channelId) => socket.send(JSON.stringify({ type: "voiceState", channelId, muted: false, deafened: false, camera: false, screen: false }));
  return { me: ready.me, channels: ready.channels, events, next, http, join, close: () => socket.close() };
};

const check = (condition, message) => {
  if (!condition) throw new Error(message);
  console.log(`ok: ${message}`);
};

try {
  await waitForServer();
  const rafael = await login(`rafael.sala.${nonce}@example.com`);
  const ana = await login(`ana.sala.${nonce}@example.com`);
  const [room, otherRoom] = rafael.channels.filter((channel) => channel.kind === "voice");

  const outside = await ana.http(`/voice/${room.id}/wellness/water`, "PUT", { enabled: true });
  check(outside.status === 409, "quem está fora da sala não muda o lembrete dela");

  rafael.join(room.id);
  ana.join(room.id);
  await new Promise((done) => setTimeout(done, 200));

  const invalid = await rafael.http(`/voice/${room.id}/wellness/water`, "PUT", { minutes: 7 });
  check(invalid.status === 400, "intervalo fora da lista é recusado");

  const turnedOn = await rafael.http(`/voice/${room.id}/wellness/water`, "PUT", { enabled: true, minutes: 15 });
  check(turnedOn.status === 200 && turnedOn.body.water.enabled && turnedOn.body.water.minutes === 15, "Rafael liga o lembrete de água de 15 em 15");
  const seenByAna = await ana.next((event) => event.type === "wellness" && event.channelId === room.id && event.change?.kind === "water");
  check(seenByAna.settings.water.enabled && seenByAna.settings.water.minutes === 15 && seenByAna.change.byUserId === rafael.me.id, "Ana vê a mesma config, com o nome de quem mudou");
  check(seenByAna.settings.water.nextInMs > 0, "o servidor diz quanto falta pro próximo");
  check(JSON.stringify(seenByAna.settings.water.options) === JSON.stringify([15, 30]) && seenByAna.settings.stretch.options.length > 0, "o servidor diz quais intervalos cada lembrete aceita");

  const changedByAna = await ana.http(`/voice/${room.id}/wellness/water`, "PUT", { minutes: 30 });
  check(changedByAna.status === 200, "Ana muda o intervalo pra 30");
  const seenByRafael = await rafael.next((event) => event.type === "wellness" && event.change?.byUserId === ana.me.id);
  check(seenByRafael.settings.water.minutes === 30 && seenByRafael.settings.water.enabled, "Rafael vê o intervalo novo da Ana, ainda ligado");

  const ringWindow = 30 * MINUTE_MS + 2000;
  const [rafaelHears, anaHears] = await Promise.all([
    rafael.next((event) => event.type === "wellnessReminder" && event.kind === "water", ringWindow),
    ana.next((event) => event.type === "wellnessReminder" && event.kind === "water", ringWindow),
  ]);
  check(rafaelHears.channelId === room.id && anaHears.channelId === room.id, "o lembrete toca pros dois da sala");
  check(rafaelHears.sound === anaHears.sound, "os dois ouvem o mesmo áudio");

  const legacy = await rafael.http(`/voice/${room.id}/wellness/water`, "POST");
  check(legacy.status === 410, "a rota do app antigo pede pra atualizar em vez de tocar");

  const carla = await login(`carla.sala.${nonce}@example.com`);
  const snapshot = await carla.next((event) => event.type === "wellness" && event.channelId === room.id);
  check(snapshot.settings.water.enabled && snapshot.settings.water.minutes === 30, "quem conecta depois recebe a config da sala");
  const otherSnapshot = await carla.next((event) => event.type === "wellness" && event.channelId === otherRoom.id);
  check(!otherSnapshot.settings.water.enabled, "a outra sala continua com a config dela");

  rafael.join(null);
  ana.join(null);
  const paused = await carla.next((event) => event.type === "wellness" && event.channelId === room.id && event.settings.water.nextInMs === null);
  check(paused.settings.water.enabled, "sala vazia pausa o timer sem desligar o lembrete");
  rafael.events.length = 0;
  await new Promise((done) => setTimeout(done, 30 * MINUTE_MS + 500));
  check(!rafael.events.some((event) => event.type === "wellnessReminder"), "sala vazia não toca lembrete");

  for (const person of [rafael, ana, carla]) person.close();
  console.log("BEM-ESTAR DA SALA OK");
} finally {
  server.kill();
  rmSync(work, { recursive: true, force: true });
}
