# Contributing to Revoada

Open an issue before a big change, so we talk about the way before the code. To run it from the source, see [Development](docs/development.md).

## What a pull request needs

- One change, with the reason in the description. If the screen changes, add a picture of before and one of after.
- Code, names and tests in English. The text that people read in the app is in Brazilian Portuguese.
- No comments in the code: the name says what it does.
- A test for the rule that changed. Tests live in `scripts/*.test.ts`:

```bash
pnpm exec tsx --test scripts/<name>.test.ts
pnpm typecheck
```

## End-to-end tests

Run `docker compose up`, or the server and LiveKit with `PARROT_DEV_AUTH=1`, and have Chrome installed:

```bash
node scripts/e2e/room.mjs
node scripts/e2e/phone-bar.mjs
node scripts/e2e/phone-share.mjs
node scripts/e2e/wellness.mjs
node scripts/e2e/music.mjs
```

- `room.mjs` opens three people and checks that everyone hears each other in the room, and that nothing leaves a bubble. CI runs it on every pull request.
- `phone-bar.mjs` opens the phone screen with the bar of a phone app and without it. CI runs it too.
- `phone-share.mjs` shares a text and a picture into a conversation, like a phone app does. CI runs it too.
- `wellness.mjs` and `music.mjs` use only the server.
- `E2E_URL` points to another address. The default is `http://localhost:4000`.

## What does not go in the repository

- **A game.** It is a website of yours and comes in through the store. The guide is `apps/server/assets/game-guide.md`.
- **What belongs to a single installation**, such as news sources, sign-in domains and your own sounds. That comes in through a variable or a folder that the server reads.
- **A sound, an image or a font without a known license.**
