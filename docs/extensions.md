# Extensions

News, music and games are extensions. Each one lives in its own files, and the rest of Revoada works without them. `REVOADA_EXTENSIONS` says which ones the server turns on, separated by commas: `news`, `music` and `store`. Without the variable, all of them; empty, none. Music has no player here: it stays off until you connect one of yours (`MUSIC_PLAYER_TOKEN`). The server registers only the routes of the ones that are on (`apps/server/src/extensions.ts`) and sends the list in `ready`, and the app hides the rest.

## News

An AI puts together the edition of the day from public sources. Sources, topics and instructions stay outside the code, in a folder that `REVOADA_NEWS_DIR` points to:

- `news.json`: the name of the bot, 1 to 6 topics (`id`, `label`, `title`, `icon`) and the sources, each one tied to a topic. The icon is one of `spark`, `chip`, `shield`, `launch`, `globe`, `book`. A topic with `launches` comes out as a list of launches, at the end, and takes no news from another source.
- `instructions.md`: the whole text that the AI reads. It says who reads the news, what to choose and how to write.

`examples/news` is a folder ready to start from. The server checks both files when it starts. If something is wrong, only the edition of the day stays off, and the log says why. Without the folder or without `AI_GATEWAY_API_KEY`, it also stays off.

| Variable | What it is for |
| --- | --- |
| `NEWS_TIME`, `NEWS_UNTIL` | Between which times the edition comes out, in São Paulo time. The default is `06:00` to `12:00` |
| `NEWS_CHANNEL` | Channel that gets the edition. The default is `news` |
| `NEWS_MODEL`, `AI_GATEWAY_URL` | Model and address of the AI |
| `NEWS_SLACK_BOT_TOKEN`, `NEWS_SLACK_CHANNEL` | Also sends the edition to a Slack channel |

## Game store

No game lives in this repository. A game of the store is a website of whoever made it, like the activities of Discord. The person sends the address in **Jogos › Colocar um jogo**, someone in `PARROT_ADMINS` approves it, and the game joins the list. The guide for people who make a game is `apps/server/assets/game-guide.md`, in Portuguese, served in `/store-games/guide.md` with a button to copy it to an AI. The example is `examples/games/bird-race`.

- **Approval.** Before it, only who sent the game and who approves can see and play it. A new address needs a new approval. Whoever sent it, or an administrator, takes it off the list at once, and an open match closes. `store_game_events` records who did what, when and with which address. The approval covers the address, not the content: the owner of the site can change the game later.
- **Isolated.** The game runs in an `iframe` with `sandbox`, with an opaque origin and a CSP that only lets it load its own files. It cannot reach the session, the storage or the routes of Revoada.
- **Through the server.** The browser never talks to the site of the game. The server fetches it and serves it in `/store-games/play/<key>/` (`apps/server/src/store-site.ts`). Only reads go through, with no cookie, no credential and no address of who plays. Paths that start with `/` are rewritten to stay inside that prefix.
- **Closed network stays out.** The server only fetches `https`, by name, on the default port. It checks the IP at connection time and refuses an internal network. `REVOADA_CLOSED_DOMAINS` lists domains it also refuses, separated by commas (default: the sign-in domains). With `PARROT_DEV_AUTH=1`, `http://localhost` is accepted. `REVOADA_OWN_SITES` lists origins of your own that it accepts even inside the network, such as `http://revoada-games:4000`.
- **In the room.** The server writes `apps/server/assets/revoada.js` into the page: who is playing, who leads, a state that everyone sees the same, and messages. The app connects the game to the server through a `MessagePort` (`lib/store-games/bridge.ts`), and the server passes it on through the `/voice/:id/store-game/ws` WebSocket, which checks the person and that they are in the room. Limits: 60 sends per second per person, 32 KB per send, 256 KB of state.
- **A game with a server.** A page with `<meta name="revoada-server" content="live">` gets a server in the match. Revoada makes the connection, never the browser: one WebSocket per match to that path of the site (`apps/server/src/store-server.ts`). Revoada says who sent each message, so the game trusts `from` without a sign-in. If the connection drops, it tries again for 30 seconds and then closes the match.
- **Microphone.** The isolated game cannot reach the microphone. `revoada.record(ms)` asks the app, which asks the person the first time, mutes the microphone of the room and shows that it is recording (`lib/store-games/mic.ts`).
- **`localStorage`** of the game is a copy in memory that the app keeps on the device of the person, up to 200 KB per game.

Test: `pnpm exec tsx --test scripts/store-games.test.ts`.

## Music of the room

Music (`music`) plays inside the room, with no bot in the list of people. Revoada has the screen, the queue and the rules. **It does not come with a player**: the service that finds and plays a track is yours, and you choose where the audio comes from. Without `MUSIC_PLAYER_TOKEN`, the server does not turn music on and the app hides the panel. With the key and the player down, a request answers that music is off.

### Connect a player

The player opens a WebSocket to `/music/player` with `Authorization: Bearer <MUSIC_PLAYER_TOKEN>`. One player connects at a time: a new one closes the one before. Every message is JSON, and the types are in `packages/shared/src/music.ts`.

| Who sends | `type` | What it says |
| --- | --- | --- |
| Server | `play` | The request (`query`), who asked (`by`) and the room: its id, the LiveKit address and a token to join it as `music` |
| Server | `act` | A button that someone pressed |
| Server | `join`, `leave` | Join the room without a request, or leave it |
| Player | `room` | The room it is in, or `null` |
| Player | `stage` | What the screen shows: the track, the queue, what it is looking for and the buttons |
| Player | `notice` | A note only for the person who asked |

The player publishes the audio to LiveKit. The buttons are the ones it sends in `actions`, with its own labels. A button with the `listen` id turns voice requests on and off, and its label is where the player says what to call it by. `scripts/e2e/music.mjs` has a small fake player to start from.

### On the screen

- The bar of the room shows the cover, the track, play and skip. The **Música** panel has the rest: time bar, volume, radio, video, voice requests, queue and the field to ask for a track (`room/Music.tsx`).
- A request goes to `POST /music/ask { query }` and plays in the room of the person. From inside a bubble, it plays in the room the bubble came from. The `!play` and `!pula` commands, and the others, also work in the conversation (`musicCommandOf`, in `packages/shared/src/music.ts`).
- The server keeps what plays and the queue in memory (`VoiceStage`), sends them in `ready.stages` and in the `stage` event, and clears them when the music leaves the room or the service drops. A click on a button becomes `POST /voice/:id/stage/actions { actionId }`.
- When the track is `seekable`, dragging the bar sends `seek:<ms>`. The arrow keys move 5 s, and PageUp and PageDown move 30 s.

Tests: `scripts/music.test.ts` and `node scripts/e2e/music.mjs`.
