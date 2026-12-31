import { chromium } from "playwright-core";
import { spawn } from "node:child_process";
import { homedir } from "node:os";
import { resolve } from "node:path";
import { mkdirSync, existsSync } from "node:fs";

const webDir = resolve(import.meta.dirname, "../../apps/desktop/out/web");
const chrome = process.env.CHROME_PATH ?? resolve(homedir(), ".cache/ms-playwright/chromium-1194/chrome-linux/chrome");
const out = resolve(import.meta.dirname, "shots/card-gallery.png");
mkdirSync(resolve(import.meta.dirname, "shots"), { recursive: true });

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const fail = (text) => {
  console.error("FALHOU:", text);
  process.exitCode = 1;
};

const portBusy = (port) => fetch(`http://127.0.0.1:${port}/`).then(() => true).catch(() => false);
const freePort = async () => {
  for (let port = 4178; port < 4198; port++) if (!(await portBusy(port))) return port;
  throw new Error("nenhuma porta livre entre 4178 e 4197");
};

let server = null;
let base = process.env.GALLERY_URL;
if (!base) {
  if (!existsSync(resolve(webDir, "index.html"))) throw new Error(`sem build web em ${webDir} — rode pnpm --filter @parrot/desktop build:web`);
  const port = await freePort();
  base = `http://127.0.0.1:${port}`;
  server = spawn("python3", ["-m", "http.server", String(port), "--bind", "127.0.0.1"], { cwd: webDir, stdio: "ignore" });
  for (let i = 0; i < 50 && !(await portBusy(port)); i++) await sleep(100);
  console.log("servindo", webDir, "em", base);
}

const browser = await chromium.launch({ executablePath: chrome, args: ["--disable-dev-shm-usage", "--no-sandbox", "--disable-gpu"] });
try {
  const page = await browser.newPage({ viewport: { width: 1400, height: 2200 } });
  page.on("console", (m) => { if (m.type() === "error") console.log("[galeria:error]", m.text().slice(0, 160)); });
  await page.goto(`${base}/#card-gallery`);
  await page.locator(".card-gallery").waitFor({ timeout: 15000 });
  await page.evaluate(() => document.fonts.ready);
  const thumbsLoaded = await page.waitForFunction(() => [...document.images].every((img) => img.complete), null, { timeout: 8000 }).then(() => true).catch(() => false);
  console.log("capas carregadas:", thumbsLoaded ? "todas" : "nem todas (sem rede?)");

  const kinds = {};
  for (const kind of ["player", "queued", "queue", "note", "help", "news"]) kinds[kind] = await page.locator(`[data-testid="card-${kind}"]`).count();
  console.log("cards na página:", JSON.stringify(kinds));
  if (kinds.player < 9 || kinds.queued < 1 || kinds.queue < 2 || kinds.note < 5 || kinds.help < 1 || kinds.news < 3) fail("faltou card na galeria");

  const newsText = await page.locator('[data-testid="gallery-news"] .message-body > p').count();
  console.log("texto reserva do card de notícias visível:", newsText);
  if (newsText > 0) fail("o app novo mostrou o texto reserva junto do card de notícias");

  const launches = await page.locator('[data-testid="gallery-news"] .card-news-launch').count();
  console.log("lançamentos do Product Hunt no card:", launches);
  if (launches !== 3) fail("o card de notícias devia mostrar 3 lançamentos");

  const progress = page.locator('[data-testid="gallery-playing"] [data-testid="player-progress"]');
  const fill = page.locator('[data-testid="gallery-playing"] [data-testid="player-progress-fill"]');
  const readBar = async () => ({ seconds: Number(await progress.getAttribute("aria-valuenow")), width: (await fill.boundingBox()).width });
  const before = await readBar();
  await sleep(2200);
  const after = await readBar();
  console.log(`barra do player: ${before.seconds}s/${Math.round(before.width)}px → ${after.seconds}s/${Math.round(after.width)}px`);
  if (!(after.seconds > before.seconds && after.width > before.width)) fail("a barra do player em playing não avançou");

  const paused = page.locator('[data-testid="gallery-paused"] [data-testid="player-progress"]');
  const pausedBefore = await paused.getAttribute("aria-valuenow");
  await sleep(1100);
  if ((await paused.getAttribute("aria-valuenow")) !== pausedBefore) fail("o player pausado andou");
  else console.log("player pausado ficou parado em", pausedBefore, "s");

  const endedFill = page.locator('[data-testid="gallery-ended"] [data-testid="player-progress-fill"]');
  console.log("player encerrado: barra em", await endedFill.evaluate((el) => el.style.width), "e card compacto:", await page.locator('[data-testid="gallery-ended"] .card-player.done').count() === 1);

  const wide = await page.locator('[data-testid="gallery-playing"] [data-testid="card-player"]').boundingBox();
  console.log("largura do card largo:", Math.round(wide.width), "px (máx 520)");
  if (wide.width > 520) fail("card passou de 520px");
  for (const panel of ["gallery-narrow-380", "gallery-narrow-320"]) {
    const overflow = await page.locator(`[data-testid="${panel}"] .gallery-chat`).evaluate((el) => {
      const limit = el.getBoundingClientRect().right;
      return [...el.querySelectorAll(".card, .card *:not(.card-player-bg)")].filter((node) => node.getBoundingClientRect().right > limit + 1).length;
    });
    console.log(`${panel}: elementos vazando pra fora do painel: ${overflow}`);
    if (overflow > 0) fail(`${panel} não coube`);
  }

  const action = page.locator('[data-testid="gallery-playing"] [data-testid="card-action-pause"]');
  await action.click();
  const busy = await action.getAttribute("aria-busy");
  console.log("ação clicada fica ocupada:", busy === "true");
  if (busy !== "true") fail("botão de ação não marcou aria-busy");
  await page.waitForFunction((el) => el.getAttribute("aria-busy") === null, await action.elementHandle(), { timeout: 3000 });
  console.log("ação liberou depois da resposta");

  await page.mouse.move(0, 0);
  const contentHeight = await page.locator(".card-gallery").evaluate((el) => el.scrollHeight);
  await page.setViewportSize({ width: 1400, height: Math.max(2200, Math.min(contentHeight, 8000)) });
  await page.waitForTimeout(300);
  await page.screenshot({ path: out, fullPage: true });
  console.log("screenshot em", out);
} finally {
  await browser.close();
  server?.kill();
}
console.log(process.exitCode ? "GALERIA COM FALHAS" : "GALERIA OK");
