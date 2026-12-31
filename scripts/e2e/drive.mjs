import { _electron as electron } from "playwright-core";
import { mkdirSync, rmSync } from "node:fs";
import { resolve } from "node:path";

const root = resolve(import.meta.dirname, "../..");
const shots = process.env.SHOTS_DIR ?? resolve(root, "scripts/e2e/shots");
mkdirSync(shots, { recursive: true });

export const gainOfPercent = (percent) => (percent / 100) ** (5 / 3);
export const isGainOf = (value, percent) => Math.abs(value - gainOfPercent(percent)) < 0.01;
export const isSilentGain = (value) => value <= 0.001;

export const launchParrot = async ({ name, email, serverUrl = "http://localhost:4000", fakeMedia = true, audible = false, keepData = false, extraArgs = [] }) => {
  const userData = resolve(process.env.E2E_USER_DATA ?? "/tmp/claude-1000/parrot-e2e", name);
  if (!keepData) rmSync(userData, { recursive: true, force: true });
  mkdirSync(userData, { recursive: true });
  const args = [resolve(root, "apps/desktop/out/main/index.js"), `--user-data-dir=${userData}`, "--no-sandbox"];
  if (fakeMedia) args.push(typeof fakeMedia === "string" ? `--use-fake-device-for-media-stream=${fakeMedia}` : "--use-fake-device-for-media-stream");
  if (!audible) args.push("--mute-audio");
  args.push(...extraArgs);
  const app = await electron.launch({ args, env: { ...process.env, PARROT_SERVER_URL: serverUrl, ELECTRON_DISABLE_SECURITY_WARNINGS: "1" } });
  const page = await app.firstWindow();
  page.on("console", (m) => { if (["error", "warning"].includes(m.type())) console.log(`[${name}:${m.type()}] ${m.text().slice(0, 300)}`); });
  page.on("pageerror", (e) => console.log(`[${name}:pageerror] ${e.message}`));
  const shot = async (label) => { await page.screenshot({ path: resolve(shots, `${name}-${label}.png`) }); console.log(`shot ${name}-${label}`); };
  const loginDev = async () => {
    await page.getByText("Servidor", { exact: true }).click();
    await page.getByTestId("dev-email").fill(email);
    await page.getByTestId("dev-login").click();
    await page.locator(".shell").waitFor({ timeout: 15000 });
  };
  const dismissToasts = async () => { for (const b of await page.locator('.toast button').all()) await b.click().catch(() => undefined); };
  return { app, page, shot, loginDev, dismissToasts };
};
