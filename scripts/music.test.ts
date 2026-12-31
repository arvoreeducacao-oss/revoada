import assert from "node:assert/strict";
import { test } from "node:test";
import { acceptsStageAction, musicCommandOf, sanitizeStage } from "../packages/shared/src/index.ts";

const TRACK = { title: "Oasis - Wonderwall", url: "https://example.com/wonderwall", thumbUrl: "https://example.com/wonderwall.jpg", durationMs: 258_000, by: "Ana", radio: false, source: "Player" };
const EMPTY = { player: null, queue: [], radio: false, listening: false, searching: "", lastAct: "", actions: [{ id: "radio", label: "Rádio", icon: "radio" }] };
const PLAYER = {
  kind: "player",
  track: TRACK,
  state: "playing",
  positionMs: 1235,
  at: "2026-01-01T12:00:00.000Z",
  radio: true,
  queueLength: 1,
  seekable: true,
  actions: ["pause", "back10", "skip", "veto", "stop"].map((id) => ({ id, label: id })),
};

test("a command typed in the chat is a music request", () => {
  assert.deepEqual(musicCommandOf("!play  wonderwall do oasis "), { type: "play", query: "wonderwall do oasis" });
  assert.deepEqual(musicCommandOf("!Toca tempo perdido"), { type: "play", query: "tempo perdido" });
  assert.deepEqual(musicCommandOf("!play"), { type: "play", query: "" });
  assert.deepEqual(musicCommandOf("!próxima"), { type: "act", act: "skip" });
  assert.deepEqual(musicCommandOf("!avança10"), { type: "act", act: "forward10" });
  assert.deepEqual(musicCommandOf("!entra"), { type: "join" });
  for (const text of ["play isso", "!deploy", "!constructor", "!", "oi !play x"]) assert.equal(musicCommandOf(text), null, text);
});

test("the server accepts the stage the player sends", () => {
  const stage = sanitizeStage({
    player: PLAYER,
    queue: [{ track: TRACK, actions: [{ id: "bump:8", label: "Tocar em seguida" }, { id: "remove:8", label: "Tirar da fila" }] }],
    radio: true,
    listening: true,
    searching: "",
    lastAct: "Ana pulou Tempo Perdido",
    actions: [{ id: "radio", label: "Rádio" }, { id: "listen", label: "Ouvindo “Maestro, toca…”" }, { id: "clear", label: "Limpar a fila" }],
  })!;
  assert.equal(stage.player?.track.thumbUrl, TRACK.thumbUrl);
  assert.equal(stage.actions.find(({ id }) => id === "listen")?.label, "Ouvindo “Maestro, toca…”");
  assert.deepEqual([stage.player?.state, stage.player?.positionMs, stage.radio, stage.listening, stage.lastAct], ["playing", 1235, true, true, "Ana pulou Tempo Perdido"]);
  for (const action of ["pause", "back10", "skip", "veto", "stop", "radio", "listen", "clear", "bump:8", "remove:8", "seek:9000"]) assert.equal(acceptsStageAction(stage, action), true, action);
  for (const action of ["bump:7", "resume", "leave", "seek:x"]) assert.equal(acceptsStageAction(stage, action), false, action);
});

test("a silent room still shows its buttons and what it is looking for", () => {
  const stage = sanitizeStage({ ...EMPTY, searching: "tempo perdido" })!;
  assert.deepEqual([stage.player, stage.searching, stage.actions.map(({ id }) => id)], [null, "tempo perdido", ["radio"]]);
  assert.equal(sanitizeStage(null), null);
});
