import assert from "node:assert/strict";
import { once } from "node:events";
import { createServer, type RequestListener } from "node:http";
import type { AddressInfo } from "node:net";
import { test, type TestContext } from "node:test";
import { WebSocketServer } from "ws";
import { linkGameServer } from "../apps/server/src/store-server.ts";
import { SiteError, askSite, describePage, headersToPass, isOpenAddress, moveInto, siteAddress, withFirstScript } from "../apps/server/src/store-site.ts";
import { EXTENSIONS, enabledExtensions } from "../packages/shared/src/extensions.ts";
import { STORE_GAME_MESSAGE_MAX_BYTES, mergeStoreState, parseStoreMessage, playersLabel, playsStoreGame, seesStoreGame, storeGameDetails, storeGameSocketUrl, storeGameUrl, storeGameWillReopen } from "../packages/shared/src/store-games.ts";

const RULES = { localhost: false, own: ["http://nossos-jogos:4000"], closedDomains: ["empresa.com.br"] };
const HOME = "/store-games/play/g1/";
const refuses = (address: string, message: RegExp) => assert.throws(() => siteAddress(address, RULES), (error: unknown) => error instanceof SiteError && message.test(error.message), address);

const siteAt = async (t: TestContext, listener: RequestListener) => {
  const server = createServer(listener).listen(0, "127.0.0.1");
  t.after(() => server.close());
  await new Promise((resolve) => server.once("listening", resolve));
  return new URL(`http://localhost:${(server.address() as AddressInfo).port}/`);
};

test("an address is a public https site", () => {
  assert.equal(siteAddress(" jogo.exemplo.com/corrida#topo ", RULES).href, "https://jogo.exemplo.com/corrida");
  refuses("http://jogo.exemplo.com", /https/);
  refuses("javascript:alert(1)", /não entendi/);
  refuses("ftp://jogo.exemplo.com", /https/);
  refuses("https://ana:senha@jogo.exemplo.com", /usuário/);
  refuses("https://jogo.exemplo.com:8443", /porta/);
  refuses("", /não entendi/);
});

test("an address that points inside is refused by its name", () => {
  for (const address of ["https://10.0.0.5", "https://0x7f.1", "https://2130706433", "https://[::1]", "https://parrot-server", "http://localhost:4000", "https://localhost"]) refuses(address, /./);
  refuses("https://interno.empresa.com.br", /rede fechada/);
  refuses("https://EMPRESA.com.br./painel", /rede fechada/);
  assert.equal(siteAddress("https://outraempresa.com.br", RULES).hostname, "outraempresa.com.br");
});

test("a site of the house opens even inside the network", () => {
  assert.equal(siteAddress("http://nossos-jogos:4000/impostor/", RULES).href, "http://nossos-jogos:4000/impostor/");
  refuses("http://nossos-jogos:4001/impostor/", /https/);
  refuses("http://nossos-jogos.exemplo.com:4000/", /https/);
});

test("a public name that resolves to a closed network is refused", () => {
  for (const address of ["10.1.2.3", "127.0.0.1", "169.254.169.254", "172.20.0.1", "192.168.0.1", "100.64.0.1", "0.0.0.0"]) assert.equal(isOpenAddress(address, 4), false, address);
  for (const address of ["::1", "::ffff:10.0.0.1", "fd00::1", "fe80::1", "64:ff9b::a00:1", "2002:a00:1::"]) assert.equal(isOpenAddress(address, 6), false, address);
  assert.equal(isOpenAddress("76.76.21.21", 4), true);
  assert.equal(isOpenAddress("2606:4700::6810:1", 6), true);
});

test("the connection itself refuses a closed network", async () => {
  await assert.rejects(askSite(new URL("https://localhost/")), (error: unknown) => error instanceof SiteError && /rede fechada/.test(error.message));
});

test("the site never sees who is playing nor sets its cookies and its cache here", async (t) => {
  const seen: Record<string, unknown>[] = [];
  const site = await siteAt(t, (req, res) => {
    seen.push(req.headers);
    res.setHeader("set-cookie", "spy=1").setHeader("cache-control", "max-age=600").setHeader("content-type", "text/html").end("ok");
  });
  const answer = await askSite(site, { cookie: "parrot=1", authorization: "Bearer abc", referer: "https://talk.example", "x-forwarded-for": "10.0.0.9", range: "bytes=0-1" });
  answer.resume();
  assert.deepEqual(Object.keys(seen[0]!).sort(), ["accept-encoding", "connection", "host", "range", "user-agent"]);
  for (const name of ["set-cookie", "cache-control"]) assert.equal(name in headersToPass(answer), false, name);
});

test("the paths of the site open inside the room", () => {
  const page = '<script src="/assets/a.js"></script><link href=/a.css><img src="https://jogo.exemplo.com/b.png"><img src="c.png"><img src="//cdn.exemplo.com/d.png"><p style="background:url(/e.png)"></p><script>const src = /x/.source</script>';
  assert.equal(
    moveInto(page, "page", "https://jogo.exemplo.com", HOME),
    `<script src="${HOME}assets/a.js"></script><link href=${HOME}a.css><img src="${HOME}b.png"><img src="c.png"><img src="//cdn.exemplo.com/d.png"><p style="background:url(${HOME}e.png)"></p><script>const src = /x/.source</script>`,
  );
  assert.equal(moveInto('@import "/base.css"; a { background: url("/f.svg") }', "style", "https://jogo.exemplo.com", HOME), `@import "${HOME}base.css"; a { background: url("${HOME}f.svg") }`);
});

test("the kit runs before anything in the page", () => {
  assert.equal(withFirstScript("<!doctype html><html><head lang=x><script>1</script>", "<kit>"), "<!doctype html><html><head lang=x><kit><script>1</script>");
  assert.equal(withFirstScript("<!doctype html><script>1</script>", "<kit>"), "<!doctype html><kit><script>1</script>");
  assert.equal(withFirstScript("<b>oi</b>", "<kit>"), "<kit><b>oi</b>");
});

test("a page made to hang the server does not", () => {
  const site = new URL("https://jogo.exemplo.com/");
  const started = performance.now();
  for (const piece of ["<head ", "<title ", "<meta ", "<link ", "<a src ", "url( ", '<img src="/']) {
    const page = piece.repeat(200_000);
    describePage(page, site);
    withFirstScript(moveInto(page, "page", site.origin, HOME), "<kit>");
  }
  assert.ok(performance.now() - started < 10_000);
});

test("the page lends its title and its own cover", () => {
  const site = new URL("https://jogo.exemplo.com/corrida/");
  assert.deepEqual(describePage('<title> Tom &amp; Rui </title><meta content="capa.png" property="og:image">', site), { title: "Tom & Rui", cover: "corrida/capa.png", server: null });
  assert.deepEqual(describePage('<meta property="og:image" content="https://outro.com/capa.png">', site), { title: "", cover: null, server: null });
  assert.equal(describePage('<link rel="apple-touch-icon" href="/icone.png">', site).cover, "icone.png");
});

test("the page says where its server is, only in its own site", () => {
  const site = new URL("https://jogo.exemplo.com/impostor/");
  const serverIn = (content: string) => describePage(`<meta name="revoada-server" content="${content}">`, site).server;
  assert.equal(serverIn("live"), "https://jogo.exemplo.com/impostor/live");
  assert.equal(serverIn("/live"), "https://jogo.exemplo.com/live");
  assert.equal(serverIn("https://outro.exemplo.com/live"), null);
  assert.equal(describePage("<title>Sozinho</title>", site).server, null);
});

const gameServerAt = async (t: TestContext) => {
  const server = new WebSocketServer({ port: 0, host: "127.0.0.1" });
  t.after(() => server.close());
  await once(server, "listening");
  const heard: unknown[] = [];
  server.on("connection", (socket) => socket.on("message", (raw) => heard.push(JSON.parse(raw.toString()))));
  return { server, heard, address: `http://localhost:${(server.address() as AddressInfo).port}/live` };
};

const until = async (done: () => boolean) => {
  for (let tries = 0; !done(); tries += 1) {
    assert.ok(tries < 500, "took too long");
    await new Promise((resolve) => setTimeout(resolve, 10));
  }
};

test("the server of a game hears the match first and answers the room", async (t) => {
  const { server, heard, address } = await gameServerAt(t);
  const answers: unknown[] = [];
  const link = linkGameServer({ address, greeting: () => ({ t: "match", id: "m1", players: [], host: "ana", state: {} }), onMessage: (message) => answers.push(message), onLost: () => assert.fail("lost") });
  t.after(link.close);
  link.send({ t: "message", from: "ana", data: { type: "hello" } });
  await until(() => heard.length === 2);
  assert.deepEqual(heard.map((message) => (message as { t: string }).t), ["match", "message"]);
  const [socket] = server.clients;
  socket!.send(JSON.stringify({ t: "send", data: { hand: ["duke"] }, to: "ana" }));
  socket!.send("not json");
  socket!.send(JSON.stringify({ t: "set", patch: { round: 2 } }));
  await until(() => answers.length === 2);
  assert.deepEqual(answers, [{ t: "send", data: { hand: ["duke"] }, to: "ana" }, { t: "set", patch: { round: 2 } }]);
  socket!.terminate();
  await until(() => heard.length === 3);
  assert.equal((heard[2] as { t: string }).t, "match");
});

test("a server that does not come back ends the match", async (t) => {
  const { server, address } = await gameServerAt(t);
  server.close();
  let lost = 0;
  const link = linkGameServer({ address, greeting: () => ({ t: "match", id: "m1", players: [], host: "ana", state: {} }), onMessage: () => undefined, onLost: () => (lost += 1), patienceMs: 50 });
  t.after(link.close);
  await until(() => lost === 1);
});

test("until approval only the author and the admins see a game", () => {
  const ana = { id: "ana" };
  const rui = { id: "rui" };
  const admin = { id: "bia", isAdmin: true };
  const game = (status: "waiting" | "approved" | "refused") => ({ status, author: { id: "ana", name: "Ana" } });
  assert.deepEqual([ana, admin, rui].map((user) => seesStoreGame(user, game("waiting"))), [true, true, false]);
  assert.deepEqual([ana, admin, rui].map((user) => seesStoreGame(user, game("approved"))), [true, true, true]);
  assert.deepEqual([ana, admin, rui].map((user) => seesStoreGame(user, game("refused"))), [true, false, false]);
  assert.equal(playsStoreGame(ana, game("refused")), false);
  assert.equal(playsStoreGame(ana, game("waiting")), true);
});

test("what the person typed is cleaned and wins over the title", () => {
  assert.deepEqual(storeGameDetails({ name: "  Corrida   maluca " }, "Título"), { name: "Corrida maluca", description: "", minPlayers: 1, maxPlayers: 8 });
  assert.equal(storeGameDetails({ name: " " }, "Título do site").name, "Título do site");
  assert.deepEqual(storeGameDetails({ name: "x", minPlayers: "6", maxPlayers: "2" }), { name: "x", description: "", minPlayers: 6, maxPlayers: 6 });
  assert.equal(storeGameDetails({ maxPlayers: "9999" }).maxPlayers, 20);
});

test("shared state replaces whole keys and drops the null ones", () => {
  assert.deepEqual(mergeStoreState({ round: 1, winner: "ana" }, { round: 2, winner: null }), { round: 2 });
});

test("only well formed messages reach the other players", () => {
  assert.deepEqual(parseStoreMessage('{"t":"send","data":{"x":1},"to":"rui"}'), { t: "send", data: { x: 1 }, to: "rui" });
  assert.deepEqual(parseStoreMessage('{"t":"send","data":null}'), { t: "send", data: null });
  assert.deepEqual(parseStoreMessage('{"t":"set","patch":{"a":1},"extra":true}'), { t: "set", patch: { a: 1 } });
  for (const text of ["", "null", "[]", '{"t":"set","patch":[1]}', '{"t":"send"}', '{"t":"kick"}', JSON.stringify({ t: "send", data: "x".repeat(STORE_GAME_MESSAGE_MAX_BYTES) })]) assert.equal(parseStoreMessage(text), null);
});

test("a game opens under its own address in the server", () => {
  assert.equal(storeGameUrl("https://talk.example/", "g1"), "https://talk.example/store-games/play/g1/");
  assert.equal(storeGameUrl("https://talk.example", "g1", "img/my%20cover.png"), "https://talk.example/store-games/play/g1/img/my%20cover.png");
  assert.equal(storeGameSocketUrl("https://talk.example", "room 1", "a b"), "wss://talk.example/voice/room%201/store-game/ws?token=a%20b");
});

test("a lost connection comes back and a refusal does not", () => {
  assert.equal(storeGameWillReopen(1006), true);
  assert.equal(storeGameWillReopen(4008), false);
});

test("the number of players reads as a sentence", () => {
  assert.equal(playersLabel({ minPlayers: 2, maxPlayers: 8 }), "De 2 a 8 pessoas");
  assert.equal(playersLabel({ minPlayers: 1, maxPlayers: 1 }), "Para uma pessoa");
  assert.equal(playersLabel({ minPlayers: 4, maxPlayers: 4 }), "Para 4 pessoas");
});

test("a server turns on every extension unless it names the ones it wants", () => {
  assert.deepEqual(enabledExtensions(null), [...EXTENSIONS]);
  assert.deepEqual(enabledExtensions(["store", "news"]), ["news", "store"]);
  assert.deepEqual(enabledExtensions([]), []);
  assert.throws(() => enabledExtensions(["chess"]), /chess/);
});
