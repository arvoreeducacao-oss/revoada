# Hosting

What each variable turns on, how people sign in and how to build the installers. Names in bold are the labels on the screen, which are in Brazilian Portuguese.

## Configure the server

| Variable | What it is for |
| --- | --- |
| `PUBLIC_URL` | Address of the server, as people open it |
| `DB_PATH` | The SQLite file. Photos, sounds and attachments stay in the same folder |
| `SESSION_SECRET` | A long random text |
| `REVOADA_LOGIN_DOMAINS` | E-mail domains that can sign in, separated by commas. Empty, nobody signs in |
| `REVOADA_LOGIN_HINT` | A sentence for the sign-in screen, such as "Company account". Without it, the screen shows the domains |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | OAuth client for the sign-in |
| `LIVEKIT_URL`, `LIVEKIT_API_KEY`, `LIVEKIT_API_SECRET` | Voice and video server |
| `PARROT_ADMINS` | E-mails of the administrators, separated by commas |
| `REVOADA_EXTENSIONS` | What to turn on: `news`, `music`, `store`. Without the variable, everything (music also needs a player) |
| `REVOADA_NEWS_DIR`, `AI_GATEWAY_API_KEY` | News. The other variables are in [Extensions](extensions.md#news) |
| `MUSIC_PLAYER_TOKEN` | Key of [your music player](extensions.md#music-of-the-room). Revoada does not come with one, and music stays off without the key |
| `PARROT_AWAY_ROOM`, `REVOADA_AWAY_ROOM_LABEL` | Name of the room that receives who spends 5 minutes away, and the short name on the screen. The default is `Sala de descanso` |
| `REVOADA_WELLNESS_SOUNDS_DIR` | Folder with your own sounds for the wellness reminders |
| `REVOADA_INSTALLERS_DIR` | Folder with the [installers](#deliver-the-app). Without it, the screen does not offer the app |
| `PARROT_BOT_TOKENS` | [Bots](bots.md), as `name:token`, separated by commas |
| `PARROT_LEGACY_HOSTS` | Old addresses of the server, if it moved. Photos already saved then open on the new one |
| `AVATARS_DIR`, `BANNERS_DIR`, `SOUNDS_DIR`, `ATTACHMENTS_DIR` | Another folder for each kind of file. The default is next to the database |
| `PORT`, `LOG_LEVEL`, `WS_HEARTBEAT_MS` | Port (`4000`), detail of the log and interval of the heartbeat of the connections |

`examples/server.env` is ready to run on your own machine. With `https` in `PUBLIC_URL`, the server does not start without your own `SESSION_SECRET`, `LIVEKIT_API_KEY` and `LIVEKIT_API_SECRET`.

## Deploy

- Server: `apps/server/Dockerfile`, with a volume in `/data` for SQLite and the variables above. It is a single process: two replicas do not share the same file.
- LiveKit: `infra/docker-compose.prod.yml` with `infra/livekit.prod.yaml`, new keys in `LIVEKIT_KEYS`, and ports 7881/tcp and 7882/udp open. For people behind a strict NAT, turn on the TURN server of LiveKit (`turn:` in the yaml) with a certificate.

## Sign in with Google

1. Create an OAuth client (type *Web application*) in the Google Cloud of your company.
2. Redirect URI: `<PUBLIC_URL>/auth/google/callback`.
3. Fill in `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` and `REVOADA_LOGIN_DOMAINS`.

`GOOGLE_CALLBACK_ORIGIN` changes only the origin of the redirect, for an address that is not registered in the Google client yet. With `PARROT_AUTH_PROXY=1`, the server trusts the `X-Auth-Request-Email` of an `oauth2-proxy` in front of it instead.

The app opens `/auth/google` in the default browser. The server checks `hd` and the e-mail of the `id_token`, creates the session and redirects to `parrot://auth?token=...`, a scheme that the app registers. If the link does not open (an AppImage without integration, for example), the page shows a code to paste in the app.

### Sign in through a phone app

A phone app of your company can open Revoada in a webview, but Google does not accept a sign-in inside a webview. The app gets the `id_token` on the phone and sends it in a form to `POST /auth/app` (field `credential`). The server checks the signature and the issuer (`GOOGLE_APP_CLIENT_IDS`, separated by commas), the age of the token (up to 10 minutes) and the domain of the account. Then it creates the session and returns to `/#token=...`, like the sign-in of the browser. Without the variable, the route answers 503. Test: `pnpm exec tsx --test scripts/app-login.test.ts`.

### Mention notices on the phone

Someone mentioned by name (`@person`) who has no open connection to Revoada can get a notice on the phone. The server sends it to the notice service of your company, in `PHONE_NOTICES_URL` (`apps/server/src/phone-notices.ts`), with the token of the service account of the pod, read from `PHONE_NOTICES_TOKEN_FILE` on each send. The text is generic: neither the message, nor the channel, nor who wrote it appears on the lock screen. A tap opens `/#channel=<id>`, straight to the conversation.

These cause no notice: `@todos` and `@aqui`, a message from a bot, someone in do not disturb, and a second mention in the same channel in less than 5 minutes. Without the two variables nothing is sent, and a failure of the service is only a line in the log. Test: `pnpm exec tsx --test scripts/phone-notices.test.ts`.

## Build the installers

The address of the server and the name of who publishes go into the app at build time:

```bash
export REVOADA_SERVER_URL=https://revoada.example.com
cd apps/desktop
npm pkg set author.name="Northwind" author.email=it@northwind.example homepage=https://northwind.example
pnpm build
pnpm exec electron-builder --mac --linux -c.appId=com.northwind.revoada -c.publish.provider=generic -c.publish.url="$REVOADA_SERVER_URL/installers/files"
```

The `appId` identifies the app on the Mac. Choose yours before the first installer and do not change it later: the Mac treats another id as another app, and whoever already installed it loses the updates and the permissions. The native Mac app gets its own in `BUNDLE_ID` ([Mac app](mac.md)).

Copy the content of `apps/desktop/release` to a folder that the server can see, and point `REVOADA_INSTALLERS_DIR` to it. Copy the `latest-*.yml` files last: they say which version is on air.

Without `REVOADA_SERVER_URL`, the app asks for the address in **Não consegue entrar?** and starts from `http://localhost:4000`.

## Deliver the app

The installers are not public. Only someone signed in to Revoada downloads them:

- **In the browser:** **Configurações › Sobre a Revoada › App para o computador**. The screen shows only what works on the computer of the person. `GET /installers` asks for the session and returns a link that lasts 10 minutes and opens a single file.
- **In the installed app:** it checks `latest-{mac,linux}.yml` 15 seconds after the person signs in and every hour, with their session (`electron-updater`, `generic` provider). The app only looks for a new version on the server that went into the build.

With a new version, the app downloads it in the background, says so on the screen and shows a green button next to the gear. **Configurações › Sobre a Revoada** has the installed version and a button to check for updates. Someone who closes the app without clicking gets the new version the next time it opens.

- Linux: the AppImage replaces its own file. The `.deb` and the `.rpm` ask for the system password (`pkexec`) to install.
- Mac: it only works with a **signed** and notarized build. Without a signature macOS refuses the change, and the app offers the `.dmg`.
- To test against a local folder: `PARROT_UPDATE_URL=http://127.0.0.1:8765/`, with the `latest-mac.yml` and the `.zip` of a higher version.

The routes are in `apps/server/src/installers.ts`. Test: `pnpm exec tsx --test scripts/installers.test.mts`.
