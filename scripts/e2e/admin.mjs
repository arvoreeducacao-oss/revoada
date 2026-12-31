import { chromium } from "playwright-core";
import { homedir } from "node:os";
import { resolve } from "node:path";
import { mkdirSync } from "node:fs";
import { fileURLToPath } from "node:url";

const aqui = resolve(fileURLToPath(import.meta.url), "..");
const server = process.env.PARROT_SERVER ?? "http://localhost:4000";
const chrome = process.env.CHROME_PATH ?? resolve(homedir(), ".cache/ms-playwright/chromium-1194/chrome-linux/chrome");
const adminEmail = process.env.PARROT_ADMIN_EMAIL ?? "ana.admin@example.com";
const pessoaEmail = process.env.PARROT_EMAIL_2 ?? "ana.souza@example.com";
const shot = (nome) => resolve(aqui, "shots", nome);
mkdirSync(resolve(aqui, "shots"), { recursive: true });

const fail = (texto) => {
  console.error("FALHOU:", texto);
  process.exitCode = 1;
};

const tokenDe = async (email) => {
  const res = await fetch(`${server}/auth/dev?email=${encodeURIComponent(email)}&client=web`, { redirect: "manual" });
  const token = /#token=([^&]+)/.exec(res.headers.get("location") ?? "")?.[1];
  if (!token) throw new Error(`sem token de dev pra ${email}: o servidor precisa de PARROT_DEV_AUTH=1`);
  return decodeURIComponent(token);
};

const chamar = async (token, method, path, body) => {
  const res = await fetch(`${server}${path}`, { method, headers: { authorization: `Bearer ${token}`, ...(body ? { "content-type": "application/json" } : {}) }, body: body ? JSON.stringify(body) : undefined });
  return { status: res.status, body: await res.json().catch(() => null) };
};

const admin = await tokenDe(adminEmail);
const pessoa = await tokenDe(pessoaEmail);
const euAdmin = await chamar(admin, "GET", "/me");
const euPessoa = await chamar(pessoa, "GET", "/me");
console.log(`admin isAdmin=${euAdmin.body.isAdmin} · pessoa isAdmin=${euPessoa.body.isAdmin}`);
if (euAdmin.body.isAdmin !== true || euPessoa.body.isAdmin === true) fail("isAdmin errado: confira PARROT_ADMINS no servidor");

const sufixo = Date.now().toString(36);
const canal = (await chamar(admin, "POST", "/channels", { name: `apagar-${sufixo}`, kind: "text" })).body;
const daPessoa = (await chamar(pessoa, "POST", `/channels/${canal.id}/messages`, { content: "mensagem da pessoa" })).body;
const doAdmin = (await chamar(admin, "POST", `/channels/${canal.id}/messages`, { content: "mensagem do admin" })).body;

const pessoaApagaDoAdmin = await chamar(pessoa, "DELETE", `/channels/${canal.id}/messages/${doAdmin.id}`);
console.log("pessoa apaga mensagem do admin:", pessoaApagaDoAdmin.status);
if (pessoaApagaDoAdmin.status !== 403) fail("pessoa comum apagou mensagem de outra pessoa");

const pessoaExcluiCanal = await chamar(pessoa, "DELETE", `/channels/${canal.id}`);
console.log("pessoa exclui canal:", pessoaExcluiCanal.status, pessoaExcluiCanal.body?.error);
if (pessoaExcluiCanal.status !== 403) fail("pessoa comum excluiu canal");

const browser = await chromium.launch({ executablePath: chrome, args: ["--disable-gpu", "--no-sandbox"] });
try {
  const page = await browser.newPage({ viewport: { width: 1400, height: 820 } });
  page.on("console", (m) => { if (m.type() === "error") console.log("[admin:error]", m.text().slice(0, 160)); });
  await page.goto(`${server}/auth/dev?email=${encodeURIComponent(adminEmail)}&client=web`);
  await page.locator(".shell").waitFor({ timeout: 20000 });
  await page.getByTestId(`channel-${canal.id}`).click();

  const linha = page.locator(".message", { hasText: "mensagem da pessoa" }).first();
  await linha.waitFor({ timeout: 10000 });
  await linha.hover();
  await linha.getByTestId("action-more").click();
  await page.getByTestId("message-menu").getByText("Apagar mensagem").click();
  await page.getByTestId("delete-dialog").filter({ hasText: "como admin" }).waitFor({ timeout: 5000 });
  await page.screenshot({ path: shot("admin-apagar-mensagem.png") });
  await page.getByTestId("delete-confirm").click();
  await linha.waitFor({ state: "detached", timeout: 10000 });
  const sobrou = (await chamar(pessoa, "GET", `/channels/${canal.id}/messages`)).body.map((m) => m.id);
  console.log("admin apagou a mensagem da pessoa pela tela:", !sobrou.includes(daPessoa.id));
  if (sobrou.includes(daPessoa.id)) fail("a mensagem da pessoa continua no servidor");

  await page.getByTestId(`channel-${canal.id}`).click({ button: "right" });
  await page.getByTestId("channel-menu-delete").click();
  await page.getByTestId("delete-channel-dialog").waitFor({ timeout: 5000 });
  await page.screenshot({ path: shot("admin-excluir-canal.png") });
  await page.getByTestId("delete-channel-confirm").click();
  await page.getByTestId(`channel-${canal.id}`).waitFor({ state: "detached", timeout: 10000 });
  const existe = (await chamar(pessoa, "GET", "/channels")).body.some((c) => c.id === canal.id);
  console.log("admin excluiu o canal pela tela:", !existe);
  if (existe) fail("o canal continua no servidor");

  const pagina = await browser.newPage({ viewport: { width: 1400, height: 820 } });
  await pagina.goto(`${server}/auth/dev?email=${encodeURIComponent(pessoaEmail)}&client=web`);
  await pagina.locator(".shell").waitFor({ timeout: 20000 });
  const primeiro = pagina.locator('[data-testid^="channel-"]').first();
  await primeiro.click({ button: "right" });
  const menuPraPessoa = await pagina.getByTestId("channel-menu").count();
  console.log("menu de excluir canal pra pessoa comum:", menuPraPessoa);
  if (menuPraPessoa > 0) fail("pessoa comum viu o menu de excluir canal");
} finally {
  await browser.close();
}

if (!process.exitCode) console.log("ADMIN OK");
