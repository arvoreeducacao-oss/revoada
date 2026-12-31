# Native Mac app

`apps/mac` is Revoada written in Swift, without Electron. It talks to the same server and the same LiveKit, so someone in it talks normally with someone in the Electron app or in the browser. It needs macOS 14.

```bash
pnpm mac                       # makes apps/mac/build/Revoada.app (release, ad hoc signature)
open apps/mac/build/Revoada.app
cd apps/mac && swift test      # tests of the protocol, the shortcuts and the drawing
```

To run it next to the installed app without mixing sign-in and permissions, build a copy with another name: `APP_NAME="Revoada Dev" BUNDLE_ID=com.example.revoada.dev CONFIG=debug apps/mac/scripts/build-app.sh`. `UNIVERSAL=1` makes arm64 and x64, and `CODESIGN_IDENTITY="Developer ID Application: ..."` signs with the hardened runtime. The script copies the icon and the interface sounds from `apps/desktop`.

**Look.** The native app follows the web app, not macOS. The colors are in `Sources/Parrot/UI/Theme.swift` and come from the previous dark theme of the web: the tokens of the current one, in `apps/desktop/src/renderer/styles.css`, were not copied yet. The font is Open Sans (`apps/mac/Resources/Fonts`, with its OFL license). The icons are Phosphor in the `bold` weight: `node apps/mac/scripts/generate-icons.mjs` makes `Sources/Parrot/UI/IconPaths.swift` again after you change the list in the script. Only the dark theme exists.

**Menu bar.** The icon changes with the state: outside a room, in a room, muted, sound off and speaking. A click opens a panel with the current room and the list of rooms. Closing the big window ends neither the app nor the call.

**Global shortcuts.** They work with Revoada in the background. All of them can be changed in **Configurações › Atalhos**.

| Action | Default key |
| --- | --- |
| Mute or unmute the microphone | ⌃⌥M |
| Turn the sound off or on | ⌃⌥D |
| Hold to talk | ⌃⌥Space |
| Leave the voice room | ⌃⌥L |
| Back to the last room | ⌃⌥J |
| Command palette | ⌃⌥P |
| Hold to mute, show the window, camera, stop the sounds | no key |

The shortcuts use `RegisterEventHotKey` (Carbon), which delivers key down and key up without asking for the Accessibility or the Input Monitoring permission. That is why a shortcut needs a key besides the modifiers. Each soundboard sound can have its own shortcut on the same screen.

**Command palette.** ⌃⌥P from any app (or ⌘K with Revoada in focus) opens a search: actions, rooms, people, sounds and text channels. The panel does not activate Revoada, so the app you were in keeps the focus.

**Soundboard.** The app downloads the sound, applies its saved volume and keeps it in `~/Library/Caches/Parrot/sounds`. In the room, the sound goes through the `SoundPlayer` of the LiveKit SDK, mixed in the microphone track. With the microphone muted, the app opens the track only during the sound and keeps the gain of the microphone at zero. Two differences from Electron: the sound does not go in the separate `soundboard` track, so a listener cannot turn down only the soundboard of someone on the native app, and formats that `AVAudioFile` does not read (ogg and webm) do not play.

**Sign in.** The button opens `/auth/google` in a system authentication session (`ASWebAuthenticationSession`), which catches the return to `parrot://auth?token=` without registering the scheme. The scheme belongs to the Electron app while both exist. Pasting the code from the browser also works. The session is in `~/Library/Application Support/<bundle id>/session`, with permission 600.

**What it has:** text channels (history, send, reply, edit, delete, react, mentions, images, attachments, members and custom status), voice rooms (join, leave, mute, sound off, volume per person, poke and being moved), camera, watching and sharing a screen, soundboard, status, unread and mention notices, choice of microphone and output, automatic mute during dictation, and opening with the Mac.

**What only Electron has:** the game store, the profile editor and the decorations of the name, bot cards, room music with controls, the bomb, wellness reminders, the entrance sound, uploading and editing sounds, DeepFilterNet3 (the native app uses the voice processing of Apple), system sound in screen sharing and automatic updates. The native app has no published installer yet: `.github/workflows/mac-native.yml` only builds it and runs the tests.
