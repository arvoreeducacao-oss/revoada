import type { FastifyInstance } from "fastify";

type LegacyOptions = { publicUrl: string; legacyHosts: string[] };
type PageRequest = { method: string; host: string; url: string; dest?: string; accept?: string };

const KEPT_PATHS = /^\/auth(\/|\?|$)/;

const opensPage = ({ method, dest, accept }: PageRequest) => method === "GET" && (dest ? dest === "document" : accept?.includes("text/html") ?? false);

export const legacyRedirect = (request: PageRequest, { publicUrl, legacyHosts }: LegacyOptions): string | null => {
  if (!legacyHosts.includes(request.host.toLowerCase())) return null;
  if (!opensPage(request) || KEPT_PATHS.test(request.url)) return null;
  return `${publicUrl}${request.url}`;
};

export const webLoginTarget = (host: string, token: string, { publicUrl, legacyHosts }: LegacyOptions) =>
  `${legacyHosts.includes(host.toLowerCase()) ? publicUrl : ""}/#token=${token}`;

export const toPublicUrl = (url: string | null, { publicUrl, legacyHosts }: LegacyOptions): string | null => {
  const legacy = legacyHosts.map((host) => `https://${host}/`).find((prefix) => url?.startsWith(prefix));
  return url && legacy ? `${publicUrl}/${url.slice(legacy.length)}` : url;
};

export const registerLegacyRedirect = (app: FastifyInstance, options: LegacyOptions) => {
  if (options.legacyHosts.length === 0) return;
  app.addHook("onRequest", async (req, reply) => {
    const target = legacyRedirect({ method: req.method, host: req.host, url: req.url, dest: req.headers["sec-fetch-dest"] as string | undefined, accept: req.headers.accept }, options);
    if (target) return reply.header("cache-control", "no-store").redirect(target, 302);
  });
};
