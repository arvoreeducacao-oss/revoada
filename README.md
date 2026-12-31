<p align="center">
  <img src="assets/icon.svg" width="72" alt="">
</p>

<h1 align="center">Revoada</h1>

<p align="center"><b>A voice, screen and text chat for one team, on your own server.</b></p>

<p align="center">
  <a href="https://github.com/user-attachments/assets/827b789d-48e1-4753-b178-ed549611df0e"><img src="assets/cover.webp" width="720" alt="Watch the Revoada film: the room is open, just walk in"></a>
</p>

- One room where everyone meets. Two people who need to talk apart open a bubble, and the room goes on without them.
- Voice, camera and screen sharing up to 1440p at 60 frames, with noise removal on your own machine.
- Channels, reactions, files and a profile that each person decorates.
- A small game store and a daily news edition are extensions: turn on only what you want.
- Works in the browser, on the phone, on Linux and on the Mac.

The app speaks Brazilian Portuguese.

## Run it

You need Docker.

```bash
docker compose up
```

Open http://localhost:4000/auth/dev?email=ana@example.com&client=web and join the room. To meet someone there, open the same link as `bob@example.com` in a private window.

This sign-in has no password and only works on your own machine. For your team, follow [Hosting](docs/hosting.md).

[Hosting](docs/hosting.md) · [Extensions](docs/extensions.md) · [Make a game](apps/server/assets/game-guide.md) · [Bots](docs/bots.md) · [Mac app](docs/mac.md) · [How the app works](docs/app.md) · [Development](docs/development.md) · [Contributing](CONTRIBUTING.md)

## License

[Apache 2.0](LICENSE). What comes from other projects is in [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).
