import type { FastifyInstance, FastifyReply } from "fastify";
import type { TokenPayload } from "google-auth-library";
import { emailDomain } from "@parrot/shared";

export const APP_LOGIN_PATH = "/auth/app";
const CREDENTIAL_MAX_BYTES = 16 * 1024;
const CREDENTIAL_MAX_AGE_S = 10 * 60;

type Account = { sub: string; email: string; name: string; picture?: string | undefined };

type AppLogin = {
  clientIds: string[];
  loginDomains: string[];
  verify: (credential: string, clientIds: string[]) => Promise<TokenPayload | undefined>;
  signIn: (reply: FastifyReply, account: Account) => unknown;
  now?: () => number;
};

export const isFromAnotherSite = (site: string | undefined, origin: string | undefined, host: string) => {
  if (site) return site !== "same-origin" && site !== "none";
  if (!origin) return false;
  return !URL.canParse(origin) || new URL(origin).host !== host;
};

export const accountFrom = (payload: TokenPayload | undefined, loginDomains: string[], nowMs: number): Account | null => {
  if (!payload?.email || !payload.email_verified || !payload.hd) return null;
  if (!loginDomains.includes(payload.hd) || !loginDomains.includes(emailDomain(payload.email))) return null;
  if (nowMs / 1000 - payload.iat > CREDENTIAL_MAX_AGE_S) return null;
  return { sub: payload.sub, email: payload.email, name: payload.name ?? payload.email, picture: payload.picture };
};

export const registerAppLogin = (app: FastifyInstance, { clientIds, loginDomains, verify, signIn, now = Date.now }: AppLogin) => {
  app.register(async (scope) => {
    scope.addContentTypeParser("application/x-www-form-urlencoded", { parseAs: "string", bodyLimit: CREDENTIAL_MAX_BYTES }, (_req, body, done) => {
      done(null, Object.fromEntries(new URLSearchParams(String(body))));
    });
    scope.post(APP_LOGIN_PATH, async (req, reply) => {
      reply.header("cache-control", "no-store");
      if (clientIds.length === 0) return reply.code(503).send({ error: "login do app desligado" });
      const { "sec-fetch-site": site, origin } = req.headers;
      if (isFromAnotherSite(site as string | undefined, origin, req.host)) return reply.code(403).send({ error: "pedido de outro site" });
      const { credential } = (req.body ?? {}) as { credential?: unknown };
      if (typeof credential !== "string" || !credential) return reply.code(400).send({ error: "credential obrigatório" });
      const payload = await verify(credential, clientIds).catch(() => undefined);
      const account = accountFrom(payload, loginDomains, now());
      if (!account) return reply.code(401).send({ error: "não autenticado" });
      return signIn(reply, account);
    });
  });
};
