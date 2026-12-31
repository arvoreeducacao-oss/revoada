import { lookup } from "node:dns";
import { Agent as LocalAgent, request as askLocal, type IncomingHttpHeaders, type IncomingMessage } from "node:http";
import { Agent, request as askOpen } from "node:https";
import { BlockList, isIP, type LookupFunction } from "node:net";
import { WebSocket } from "ws";
import { STORE_GAME_STATE_MAX_BYTES } from "@parrot/shared";
import { config } from "./config.js";

const TIMEOUT_MS = 20_000;
const MAX_HOPS = 3;
const TEXT_MAX_BYTES = 32 * 1024 * 1024;
const ASKED = ["accept", "range", "if-none-match", "if-modified-since"] as const;
const ANSWERED = ["content-type", "content-length", "content-range", "content-encoding", "accept-ranges", "etag", "last-modified"] as const;
const REDIRECTS = [301, 302, 303, 307, 308];

export class SiteError extends Error {}

const CLOSED_V4: [string, number][] = [["0.0.0.0", 8], ["10.0.0.0", 8], ["100.64.0.0", 10], ["127.0.0.0", 8], ["169.254.0.0", 16], ["172.16.0.0", 12], ["192.0.0.0", 24], ["192.0.2.0", 24], ["192.88.99.0", 24], ["192.168.0.0", 16], ["198.18.0.0", 15], ["198.51.100.0", 24], ["203.0.113.0", 24], ["224.0.0.0", 4], ["240.0.0.0", 4]];
const CLOSED_V6: [string, number][] = [["2001::", 32], ["2001:db8::", 32], ["2002::", 16]];
const closed = new BlockList();
for (const [address, prefix] of CLOSED_V4) closed.addSubnet(address, prefix, "ipv4");
for (const [address, prefix] of CLOSED_V6) closed.addSubnet(address, prefix, "ipv6");
const publicV6 = new BlockList();
publicV6.addSubnet("2000::", 3, "ipv6");

export const isOpenAddress = (address: string, family: number) => (family === 6 ? publicV6.check(address, "ipv6") && !closed.check(address, "ipv6") : !closed.check(address, "ipv4"));

const CLOSED_SITE = "este endereço é de uma rede fechada, e o jogo precisa estar num site aberto";

const openLookup: LookupFunction = (hostname, options, done) =>
  lookup(hostname, { ...options, all: true }, (error, found) => {
    if (error) return done(error, "");
    if (found.length === 0 || found.some(({ address, family }) => !isOpenAddress(address, family))) return done(new SiteError(CLOSED_SITE), "");
    if (options.all) done(null, found);
    else done(null, found[0]!.address, found[0]!.family);
  });

const openAgent = new Agent({ keepAlive: true, lookup: openLookup });
const localAgent = new LocalAgent({ keepAlive: true });

const isUnder = (host: string, domain: string) => host === domain || host.endsWith(`.${domain}`);

export const siteAddress = (text: string, { localhost, own, closedDomains } = config.gameSites) => {
  const typed = text.trim();
  const full = /^[a-z]+:\/\//i.test(typed) ? typed : `https://${typed}`;
  if (!typed || !URL.canParse(full)) throw new SiteError("não entendi o endereço");
  const url = new URL(full);
  url.hash = "";
  if ((localhost && url.hostname === "localhost") || own.includes(url.origin)) return url;
  const host = url.hostname.replace(/\.$/, "");
  if (url.protocol !== "https:") throw new SiteError("o endereço precisa começar com https");
  if (url.username || url.password || url.port) throw new SiteError("o endereço não pode ter usuário, senha nem porta");
  if (isIP(host) || host.startsWith("[") || !host.includes(".")) throw new SiteError("use o nome do site, como jogo.exemplo.com");
  if (closedDomains.some((domain) => isUnder(host, domain))) throw new SiteError(CLOSED_SITE);
  return url;
};

export const askSite = (target: URL, asked: IncomingHttpHeaders = {}, method = "GET") =>
  new Promise<IncomingMessage>((resolve, reject) => {
    const passed = Object.fromEntries(ASKED.flatMap((name) => (asked[name] ? [[name, asked[name]]] : [])));
    const isLocal = target.protocol === "http:";
    const options = { method, timeout: TIMEOUT_MS, headers: { ...passed, "accept-encoding": "identity", "user-agent": "Revoada" } };
    const call = isLocal ? askLocal(target, { ...options, agent: localAgent }, resolve) : askOpen(target, { ...options, agent: openAgent }, resolve);
    call.on("timeout", () => call.destroy(new SiteError("o site do jogo demorou demais para responder")));
    call.on("error", (error) => reject(error instanceof SiteError ? error : new SiteError("o site do jogo não respondeu", { cause: error })));
    call.end();
  });

export const openSiteSocket = (address: string) => {
  const target = new URL(address);
  const isLocal = target.protocol === "http:";
  target.protocol = isLocal ? "ws:" : "wss:";
  return new WebSocket(target, { handshakeTimeout: TIMEOUT_MS, maxPayload: STORE_GAME_STATE_MAX_BYTES, perMessageDeflate: false, headers: { "user-agent": "Revoada" }, ...(isLocal ? {} : { lookup: openLookup }) });
};

export const headersToPass = (answer: IncomingMessage) => Object.fromEntries(ANSWERED.flatMap((name) => (answer.headers[name] ? [[name, answer.headers[name]]] : [])));

export const redirectOf = (answer: IncomingMessage, target: URL) => {
  const next = REDIRECTS.includes(answer.statusCode ?? 0) ? answer.headers.location : undefined;
  return next && URL.canParse(next, target) ? new URL(next, target) : null;
};

export const kindOf = (answer: IncomingMessage) => {
  const type = answer.headers["content-type"] ?? "";
  if (/^text\/html\b/i.test(type)) return "page";
  return /^text\/css\b/i.test(type) ? "style" : "file";
};

export const readText = async (answer: IncomingMessage) => {
  const chunks: Buffer[] = [];
  let size = 0;
  if ((answer.headers["content-encoding"] ?? "identity") !== "identity") {
    answer.destroy();
    throw new SiteError("o site só manda a página compactada");
  }
  for await (const chunk of answer as AsyncIterable<Buffer>) {
    size += chunk.length;
    if (size > TEXT_MAX_BYTES) throw new SiteError("a página do jogo é grande demais");
    chunks.push(chunk);
  }
  return Buffer.concat(chunks).toString("utf8");
};

const ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " " };
const decoded = (text: string) => text.replace(/&(#x?[0-9a-f]+|[a-z]+);/gi, (whole, name: string) => {
  if (!name.startsWith("#")) return ENTITIES[name.toLowerCase()] ?? whole;
  const code = /^#x/i.test(name) ? Number.parseInt(name.slice(2), 16) : Number(name.slice(1));
  return code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : whole;
});

const attribute = (tag: string, name: string) => {
  const found = new RegExp(`\\s${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s>]+))`, "i").exec(tag);
  return found ? decoded(found[1] ?? found[2] ?? found[3] ?? "") : null;
};

export const pathInSite = (url: URL) => url.href.slice(url.origin.length + 1);

const inPage = (page: string, tag: string, mark: string, name: string, value: string) => {
  const found = [...page.matchAll(new RegExp(`<${tag}\\b[^<>]*>`, "gi"))].find(([text]) => attribute(text, mark)?.toLowerCase() === name);
  return found ? attribute(found[0], value) : null;
};

const ownAddress = (found: string | null, target: URL) => {
  const address = found && URL.canParse(found, target) ? new URL(found, target) : null;
  return address?.origin === target.origin ? address : null;
};

const coverIn = (page: string, target: URL) => {
  const cover = ownAddress(inPage(page, "meta", "property", "og:image", "content") ?? inPage(page, "link", "rel", "apple-touch-icon", "href"), target);
  return cover && pathInSite(cover);
};

export const describePage = (page: string, target: URL) => ({ title: decoded(/<title[^<>]*>([^<]*)<\/title>/i.exec(page)?.[1] ?? "").trim(), cover: coverIn(page, target), server: ownAddress(inPage(page, "meta", "name", "revoada-server", "content"), target)?.href ?? null });

export const openPage = async (address: string) => {
  let target = siteAddress(address);
  for (let hop = 0; hop <= MAX_HOPS; hop += 1) {
    const answer = await askSite(target);
    const next = redirectOf(answer, target);
    if (next || answer.statusCode !== 200 || kindOf(answer) !== "page") answer.destroy();
    if (next) {
      target = siteAddress(next.href);
      continue;
    }
    if (answer.statusCode !== 200) throw new SiteError(`o site do jogo respondeu com o erro ${answer.statusCode}`);
    if (kindOf(answer) !== "page") throw new SiteError("este endereço não abre uma página");
    return { url: target.href, ...describePage(await readText(answer), target) };
  }
  throw new SiteError("o site do jogo redireciona sem parar");
};

const escaped = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

export const moveInto = (text: string, kind: "page" | "style", origin: string, home: string) => {
  const site = `(?:${escaped(origin)})?/(?!/)`;
  const inStyles = text.replace(new RegExp(`(url\\(\\s*["']?|@import\\s+["'])${site}`, "gi"), `$1${home}`);
  if (kind === "style") return inStyles;
  const inTag = new RegExp(`(\\s(?:src|href|poster|srcset)\\s*=\\s*["']?)${site}`, "gi");
  return inStyles.replace(/<[a-z][^<>]*>/gi, (tag) => tag.replace(inTag, `$1${home}`));
};

export const withFirstScript = (page: string, script: string) => {
  const at = /<head[^<>]*>/i.exec(page) ?? /<html[^<>]*>/i.exec(page) ?? /<!doctype[^<>]*>/i.exec(page);
  const end = at ? at.index + at[0].length : 0;
  return `${page.slice(0, end)}${script}${page.slice(end)}`;
};
