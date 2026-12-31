import assert from "node:assert/strict";
import { test } from "node:test";
import { COMMAND_LABELS, ariaKeysOf, commandFor, keysOf, type Command } from "../apps/desktop/src/renderer/lib/keys.ts";

const commands = Object.keys(COMMAND_LABELS) as Command[];
const press = (key: string, held: Partial<Record<"metaKey" | "ctrlKey" | "altKey" | "shiftKey", boolean>> = {}) => ({ key, metaKey: false, ctrlKey: false, altKey: false, shiftKey: false, ...held });

test("every command has its own keys", () => {
  assert.equal(new Set(commands.map((command) => keysOf(command, true))).size, commands.length);
  assert.equal(new Set(commands.map((command) => ariaKeysOf(command, false))).size, commands.length);
});

test("the Mac listens to Command and the others to Control", () => {
  assert.equal(commandFor(press("d", { metaKey: true }), true), "mic");
  assert.equal(commandFor(press("d", { ctrlKey: true }), true), null);
  assert.equal(commandFor(press("d", { ctrlKey: true }), false), "mic");
  assert.equal(commandFor(press("d", { metaKey: true }), false), null);
});

test("Shift tells a new bubble from the way back to the room", () => {
  assert.equal(commandFor(press("b", { metaKey: true }), true), "bubble");
  assert.equal(commandFor(press("B", { metaKey: true, shiftKey: true }), true), "room");
});

test("the slash opens the list also on keyboards where it asks for Shift", () => {
  assert.equal(commandFor(press("/", { metaKey: true }), true), "help");
  assert.equal(commandFor(press("/", { ctrlKey: true, shiftKey: true }), false), "help");
});

test("a letter alone, or with Alt, stays with who is typing", () => {
  assert.equal(commandFor(press("d"), true), null);
  assert.equal(commandFor(press("d", { metaKey: true, altKey: true }), true), null);
});

test("the keys read the way each system writes them", () => {
  assert.equal(keysOf("call", true), "⇧⌘H");
  assert.equal(keysOf("call", false), "Ctrl+Shift+H");
  assert.equal(ariaKeysOf("call", true), "Meta+Shift+H");
});
