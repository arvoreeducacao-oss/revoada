import { randomBytes } from "node:crypto";
import { OAuth2Client } from "google-auth-library";
import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import { DEEP_LINK_SCHEME, LOGIN_OPTIONS_PATH, emailDomain, type LoginOptions } from "@parrot/shared";
import { registerAppLogin } from "./app-login.js";
import { config } from "./config.js";
import { webLoginTarget } from "./legacy-host.js";
import { sessions, users } from "./db.js";

const pendingStates = new Map<string, number>();
const pendingClients = new Map<string, LoginClient>();
const STATE_TTL_MS = 5 * 60 * 1000;

const oauth = new OAuth2Client({
  clientId: config.google.clientId,
  clientSecret: config.google.clientSecret,
  redirectUri: `${config.google.callbackOrigin}/auth/google/callback`,
});

const emailAllowed = (email: string) => config.loginDomains.includes(emailDomain(email));

const escapeHtml = (value: string) => value.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

const SEAL = `<svg class="seal" viewBox="0 0 100 100" aria-hidden="true"><rect width="100" height="100" rx="28" fill="#1F1D18"/><g transform="translate(5 2) scale(.9)" fill="none" stroke="#FEFEFC" stroke-linecap="round" stroke-linejoin="round"><path d="M20 56V48C20 8 80 8 80 48V62C80 78 74 84 68 85" stroke-width="10"/><path d="M21 52V62M79 52V62" stroke-width="18"/><circle cx="48" cy="85" r="12" fill="#F2B533" stroke="none"/></g></svg>`;

const page = (title: string, body: string) => `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="color-scheme" content="dark"><title>${escapeHtml(title)} · Revoada</title>
<style>*{box-sizing:border-box}body{margin:0;min-height:100vh;padding:24px 16px;display:grid;place-items:center;color:#f2f0e9;font:450 16px/1.4 Figtree,system-ui,sans-serif;background:radial-gradient(60vw 60vw at 22% 24%,rgb(190 129 45/.24),transparent),radial-gradient(60vw 60vw at 84% 16%,rgb(47 127 114/.24),transparent),radial-gradient(60vw 60vw at 72% 96%,rgb(141 63 105/.26),transparent),#131215}
main{width:min(460px,100%);min-height:min(460px,calc(100vw - 32px));padding:56px 48px;border-radius:230px;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:16px;text-align:center;background:radial-gradient(circle at 30% 16%,rgb(255 255 255/.22),rgb(255 255 255/.06) 30%,transparent 56%),rgb(255 255 255/.07);box-shadow:inset 0 0 0 1.5px rgb(255 255 255/.42),inset 0 -14px 40px rgb(255 255 255/.12),0 18px 50px rgb(0 0 0/.22)}
.seal{width:64px;height:64px}h1{font-size:24px;font-weight:650;line-height:1.2;letter-spacing:-.01em;margin:0;text-wrap:balance}p{margin:0;font-size:15px;color:#c2beb3;text-wrap:balance;overflow-wrap:anywhere}
a.btn{display:inline-flex;align-items:center;height:50px;padding:0 24px;border-radius:999px;background:#f2b533;color:#1f1d18;font-weight:600;text-decoration:none}a.btn:hover{background:#f7c95a}a.btn:focus-visible,summary:focus-visible{outline:2px solid #f2b533;outline-offset:3px}
details{width:min(280px,100%);font-size:14px;color:#c2beb3}summary{min-height:44px;display:inline-flex;align-items:center;cursor:pointer;list-style:none}summary::-webkit-details-marker{display:none}summary:hover{color:#f2f0e9}
code{display:block;margin-top:8px;padding:12px 14px;border-radius:12px;background:rgb(0 0 0/.34);color:#f2f0e9;font:13px/1.5 ui-monospace,monospace;user-select:all;word-break:break-all}</style></head><body><main>${SEAL}${body}</main></body></html>`;

type LoginClient = "desktop" | "web";
const clientOf = (value: unknown): LoginClient => (value === "web" ? "web" : "desktop");

const finishLogin = (reply: FastifyReply, userId: string, client: LoginClient = "desktop") => {
  const token = randomBytes(32).toString("base64url");
  sessions.create(userId, token);
  if (client === "web") return reply.redirect(webLoginTarget(reply.request.host, token, config));
  const deepLink = `${DEEP_LINK_SCHEME}://auth?token=${token}`;
  return reply
    .type("text/html")
    .send(
      page(
        "Login concluído",
        `<h1>Você entrou</h1>
         <a class="btn" href="${deepLink}">Abrir a Revoada</a>
         <details><summary>O app não abriu?</summary><p>Copie o código e cole na tela de entrar.</p><code>${token}</code></details>
         <script>location.href=${JSON.stringify(deepLink)}</script>`,
      ),
    );
};

const rejectLogin = (reply: FastifyReply, reason: string) =>
  reply.code(403).type("text/html").send(page("Acesso negado", `<h1>Não deu para entrar</h1><p>${escapeHtml(reason)}</p>${config.loginDomains.length > 0 ? `<p>Use uma conta ${config.loginDomains.map((domain) => `@${domain}`).join(" ou ")}.</p>` : ""}`));

const registerProxyLogin = (app: FastifyInstance) => {
  app.log.warn("PARROT_AUTH_PROXY=1: /auth/google confia no X-Auth-Request-Email entregue pelo oauth2-proxy do Traefik");
  app.get("/auth/google", async (req, reply) => {
    const email = String(req.headers["x-auth-request-email"] ?? "").toLowerCase();
    if (!email) return rejectLogin(reply, "O proxy de login não identificou sua conta. Tente de novo pelo app.");
    if (!emailAllowed(email)) return rejectLogin(reply, `A conta ${email} não entra nesta Revoada.`);
    const preferred = String(req.headers["x-auth-request-preferred-username"] ?? "");
    const name = preferred && !preferred.includes("@") ? preferred : email.split("@")[0]!.split(".").map((p) => p.charAt(0).toUpperCase() + p.slice(1)).join(" ");
    const user = users.upsertFromGoogle({ sub: `proxy:${email}`, email, name });
    return finishLogin(reply, user.id, clientOf((req.query as { client?: string }).client));
  });
};

export const registerAuthRoutes = (app: FastifyInstance) => {
  registerAppLogin(app, {
    clientIds: config.google.appClientIds,
    loginDomains: config.loginDomains,
    verify: async (idToken, audience) => (await oauth.verifyIdToken({ idToken, audience })).getPayload(),
    signIn: (reply, account) => finishLogin(reply, users.upsertFromGoogle(account).id, "web"),
  });

  app.get(LOGIN_OPTIONS_PATH, async (): Promise<LoginOptions> => ({ hint: config.loginHint }));
  if (config.loginDomains.length === 0) app.log.warn("REVOADA_LOGIN_DOMAINS vazio: ninguém entra com Google");

  if (config.authProxy) registerProxyLogin(app);

  if (!config.authProxy) app.get("/auth/google", async (req, reply) => {
    if (!config.google.clientId) return reply.code(500).send({ error: "GOOGLE_CLIENT_ID não configurado" });
    const state = randomBytes(16).toString("hex");
    pendingStates.set(state, Date.now() + STATE_TTL_MS);
    pendingClients.set(state, clientOf((req.query as { client?: string }).client));
    const url = oauth.generateAuthUrl({
      access_type: "online",
      prompt: "select_account",
      scope: ["openid", "email", "profile"],
      hd: config.loginDomains.length === 1 ? config.loginDomains[0] : "*",
      state,
    });
    return reply.redirect(url);
  });

  app.get("/auth/google/callback", async (req, reply) => {
    const { code, state, error } = req.query as { code?: string; state?: string; error?: string };
    if (error) return rejectLogin(reply, `Google devolveu: ${error}`);
    if (!code || !state || !pendingStates.has(state) || pendingStates.get(state)! < Date.now()) {
      return rejectLogin(reply, "Sessão de login expirada. Tente de novo pelo app.");
    }
    pendingStates.delete(state);
    const client = pendingClients.get(state) ?? "desktop";
    pendingClients.delete(state);
    const { tokens } = await oauth.getToken(code);
    if (!tokens.id_token) return rejectLogin(reply, "Google não devolveu identidade.");
    const ticket = await oauth.verifyIdToken({ idToken: tokens.id_token, audience: config.google.clientId });
    const payload = ticket.getPayload();
    if (!payload?.email || !payload.email_verified) return rejectLogin(reply, "E-mail não verificado.");
    if (!payload.hd || !config.loginDomains.includes(payload.hd) || !emailAllowed(payload.email)) {
      return rejectLogin(reply, `A conta ${payload.email} não entra nesta Revoada.`);
    }
    const user = users.upsertFromGoogle({ sub: payload.sub, email: payload.email, name: payload.name ?? payload.email, picture: payload.picture });
    return finishLogin(reply, user.id, client);
  });

  if (config.devAuth) {
    app.log.warn("PARROT_DEV_AUTH=1: /auth/dev aceita qualquer e-mail permitido, sem senha");
    app.get("/auth/dev", async (req, reply) => {
      const { email } = req.query as { email?: string };
      if (!email?.includes("@") || (config.loginDomains.length > 0 && !emailAllowed(email))) return rejectLogin(reply, "Informe ?email=ana@example.com");
      const name = email.split("@")[0]!.split(".").map((p) => p.charAt(0).toUpperCase() + p.slice(1)).join(" ");
      const user = users.upsertFromGoogle({ sub: `dev:${email}`, email, name });
      return finishLogin(reply, user.id, clientOf((req.query as { client?: string }).client));
    });
  }

  app.post("/auth/logout", async (req, reply) => {
    const token = bearerToken(req);
    if (token) sessions.revoke(token);
    return reply.send({ ok: true });
  });
};

export const bearerToken = (req: FastifyRequest): string | undefined => {
  const header = req.headers.authorization;
  if (header?.startsWith("Bearer ")) return header.slice(7);
  const query = req.query as { token?: string };
  return query.token;
};

export const requireUser = (req: FastifyRequest, reply: FastifyReply) => {
  const token = bearerToken(req);
  const user = token ? sessions.resolve(token) : undefined;
  if (!user) {
    reply.code(401).send({ error: "não autenticado" });
    return undefined;
  }
  return user;
};
