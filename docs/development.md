# Development

You need Node 22, pnpm and Docker.

```bash
pnpm install
pnpm icon
pnpm assets
docker compose up -d livekit
cp examples/server.env apps/server/.env
pnpm dev:server
pnpm dev:desktop
```

- `pnpm icon` draws the icons from `assets/icon.svg`.
- `pnpm assets` puts together the model that removes noise from the microphone (24 MB, with its checksum verified).
- `docker compose up -d livekit` starts the voice server on `localhost:7880`. Without Docker, run `livekit-server --config infra/livekit.yaml`.
- `examples/server.env` lets you in without Google, on your own machine only. On the sign-in screen, open **Não consegue entrar?** and use **Login dev** with an e-mail of the `example.com` domain.

To work on the browser version, build it once with `pnpm --filter @parrot/desktop build:web`. The server then serves it on http://localhost:4000.

## How the parts fit

| Part | What it is | Where |
| --- | --- | --- |
| Server | Fastify and SQLite: sign-in, channels, messages, presence and the LiveKit permissions | `apps/server` |
| Voice and video | [LiveKit](https://livekit.io). It only forwards packets, and each machine encodes what it sends | `infra` |
| App | React, in the browser, on the phone and in Electron | `apps/desktop` |
| Mac app | Swift and SwiftUI. It lives in the menu bar and has global shortcuts | `apps/mac` |
| Contract | Types and rules that the server and the app share | `packages/shared` |

The app used to be called Parrot. The old name stays in what people do not see: packages, the `parrot://` address, the data folder and the `PARROT_*` variables. Changing it would sign out everyone who already installed the app, and break their updates.
