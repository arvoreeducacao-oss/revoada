# Bots

A bot is a user with a fixed token. In the environment of the server:

```
PARROT_BOT_TOKENS=bot-name:a-long-token
```

The bot sends the token as `Authorization: Bearer` in the same routes as the app (`/channels`, `/channels/:id/messages`, `/voice/:id/token`) and in `/ws?token=`.

For voice, it gets the LiveKit token in `/voice/:id/token` and joins the room with the [LiveKit server SDK](https://docs.livekit.io/home/server/). There it publishes sound and subscribes to the sound of the people, which arrives in PCM. A bot only takes a place in a room with a limit if it sends `voiceState` through the WebSocket, and it only changes rooms when moved if it handles the `voiceMoved` event.

## Cards

A bot can send a `card` with the message (`POST /channels/:id/messages { content?, card? }`) and edit it later (`PATCH /channels/:id/messages/:mid { content?, card? }`, only the author; everyone gets `messageUpdated`). A person who sends a `card` gets 400. The types are in `packages/shared` (`MessageCard`):

- `player`: cover, title, who asked for it, and a progress bar that the app moves on its own from `positionMs` and `at`. It has the states playing, paused, played, skipped and stopped, and `seekable` when the bot accepts a new position.
- `queued` and `queue`.
- `note`, with the tones info, success, warn, error and muted.
- `help`.

Each card has up to 8 `actions` (icon, style, active, disabled). A click becomes `POST /channels/:id/messages/:mid/actions { actionId }`. The server sends `{ type: "cardAction", messageId, channelId, actionId, user }` only to the connections of the author of the message, and answers 409 if the bot is not connected.

A `seekable` player also accepts `seek:<ms>`, an action that is not in the list: that is how dragging the bar sends the position. The server only lets it through while the track is playing or paused and has a known duration. The server also drops any field of the card outside the contract.

For a gallery of every state, open the app with `#card-gallery` (`node scripts/e2e/card-gallery.mjs`).
