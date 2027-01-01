# How the app works

The rules behind each part of the screen, for people who change the code. Names in bold are the labels on the screen, which are in Brazilian Portuguese.

## Room and bubbles

- Everyone meets in one room: the first voice room of the list. A person who opens Revoada for the first time lands there. Other rooms that already exist keep working, and show up as a bubble when someone is in them.
- A **bubble** is a conversation apart. Pick the people in **Nova bolha**, or open the menu of a person and click **Chamar para uma bolha**. Whoever was called gets an invitation and decides.
- Each bubble has its own LiveKit room, so people outside receive no voice, camera or screen from inside. In the database it is a voice channel with the `bubble` column. It ends 30 s after it empties, and its conversation goes with it. Each person can have up to 3 open.
- A locked bubble only takes who is inside, who was invited and who was admitted. Someone outside asks to come in, and someone inside answers. The server refuses everyone else in `/voice/:id/token` with 423. The rules are in `packages/shared/src/bubble.ts` and the routes in `apps/server/src/bubbles.ts`. Test: `scripts/bubbles.test.ts`.
- A room can have a limit of people. The server enforces it: `/voice/:id/token` answers 409 when the room is full. It counts distinct people present in the WebSocket, plus who got a token in the last 20 s and has not sent `voiceState` yet. That reservation stops two requests at the same time from taking the last place.
- Someone who spends 5 min with the microphone and the sound off moves to the away room. The clock runs on the server (`apps/server/src/away.ts`), per person, from the `voiceState` with `muted` and `deafened`. Turning the sound or the microphone on, changing rooms or leaving resets it. Muting the microphone alone does not count. The server sends `voiceMoved` with `reason: "away"`, the app changes rooms and says so, with a button to go back. Bots stay out of the rule, and someone already in the away room is not moved again. With the room full, the server tries again at the next deadline. Without the room, the rule does nothing.
- The away room is found by its name, whatever the case and the accents, and whoever hosts creates a room with that name. `PARROT_AWAY_ROOM` changes the name (default: "Sala de descanso"), `REVOADA_AWAY_ROOM_LABEL` is the short name on the screen, and `PARROT_AWAY_MOVE_MS` changes the time. The server tells the app both names in `ready` (`awayRoom`). Test: `pnpm exec tsx --test scripts/away-room.test.ts`.
- The volume of each person (0 to 200%) and mute just for me are in the menu of the person and in the settings, saved per identity in `localStorage`. The slider is not a direct gain. Up to 100% the gain is `(v/100)^(5/3)`, the power that makes half of the slider sound like half of the volume (50% = -10 dB, 20% = -23 dB, 1% = -67 dB, silent in practice). Above 100% it is a linear boost up to 2x, so it does not clip. The scale is in `src/renderer/lib/volume.ts` and also applies to the soundboard volume and to the YouTube video of the room music, converted to the `setVolume` of the embed, which only takes a whole number from 0 to 100. The volume saved in each soundboard sound is still a direct gain: that one is a mixing trim, not a listening control.
- The **só pra você** volume of the soundboard applies to what arrives, not to what leaves. The `soundboard` track that goes to LiveKit carries only the trim saved in the sound, and each app applies its own volume to the track it receives, by the `trackName` of the publication. The mute button next to the slider silences the received track and the local playback without losing the value of the slider, saved in `parrot.soundboard.muted`.

**Shortcuts.** They are in `apps/desktop/src/renderer/lib/keys.ts`, work while Revoada is in front, and appear in the tip of each button, in the **Mais** menu and in **Configurações › Atalhos**. The key is ⌘ on the Mac and Ctrl elsewhere. Microphone `⌘D` and camera `⌘E`, as in Google Meet. Join and leave `⇧⌘H`, as in Slack. Hand `⇧⌘L`. New bubble `⌘B` (the first press picks the people, the second opens it). Back to the room `⇧⌘B`. Search `⌘K`. List of shortcuts `⌘/`. The ones each person records in the settings also work, and in the installed app they work with Revoada in the background.

## Conversation of the room

The room has its own conversation, in the panel on the right, whether or not you are in the call. Each bubble has one too: only who is in the bubble reads it, and it disappears when the bubble ends. A new message in a channel you are not looking at marks the line and adds to the count. Opening the conversation clears it.

## Screen sharing

- The picker belongs to Revoada on every platform: screens and windows in tabs, search, live preview, quality and a box to share the sound. The native macOS picker is not used.
- On the Mac, Revoada needs the Screen and System Audio Recording permission. Without it macOS delivers no screen and no window. The app says so before it opens the picker, and offers to open the system settings and to reopen Revoada.
- Quality: 720p30, 1080p30, 1080p60 and 1440p60, in the picker or in the menu next to the screen button. Changing it, or changing the screen or window, does not stop the sharing.
- **Nitidez** keeps the resolution and drops frames when the network gets tight. **Fluidez** does the opposite.
- No simulcast on the screen: whoever watches always gets the full version. With simulcast, 1440p60 never sent the high layer.
- Sound of the screen: the Mac (13+) and Windows 11 send the sound of the computer without the voices of the room. Windows 10 and Linux send everything, the room included, so whoever shares needs headphones.
- While the screen is on air, a floating bar stays above the other windows, to change what is shared or to stop.
- Codec: H.264 on the Mac, VP8 on Linux. On the Mac, the encoder measured was OpenH264 (software), not the hardware one. NVIDIA on Linux has no VA-API in Chromium, so it encodes in software.
- Linux with Wayland captures through PipeWire (the `WebRTCPipeWireCapturer` flag is already on). There the live preview is off, and the picker shows the thumbnail.
- A test sound cannot start inside Revoada. On the Mac and on Windows 11 the capture uses `loopbackWithoutChrome`, which leaves out all the sound of the Revoada process on purpose: that is what stops the voices of the room from coming back as an echo. A tone played inside the app arrived at -92 dB at the receiver, the same as silence, and a tone from outside arrived at -35 dB. Measure by frequency at the receiver, not by ear.

## Noise removal

The microphone goes through [DeepFilterNet3](https://github.com/Rikorose/DeepFilterNet) (MIT/Apache) in an AudioWorklet, with the `deepfilternet3-noise-filter` package.

- The WASM (16 MB) is in git, compressed with brotli (`assets/deepfilternet3`, 2.7 MB). The model (8 MB) comes from the `deepfilternet3-noise-filter@1.0.2` package on jsDelivr. `pnpm assets` puts both together and checks the SHA256 fixed in `scripts/fetch-deepfilternet3.mjs`. They land in `apps/desktop/src/renderer/public/deepfilternet3`, and the app reads them through `parrot-assets://`, without using the network.
- In the browser, the server sends the WASM in brotli (the Docker build runs `scripts/precompress-web.mjs`), and the service worker keeps both in a cache of their own that survives new versions. Joining the room waits for the filter for 1.5 s at most. If it is not ready, the person joins with the noise removal of the browser, and DeepFilterNet3 takes over when it finishes loading.
- With the noise removal of Revoada on, the Chromium one is turned off in `getUserMedia`, so the two do not pile up. Turning it off brings the Chromium one back. The strength (20 to 100 dB) is in **Configurações › Voz e vídeo**.

## Dictation

Revoada mutes your microphone while you dictate in another app and opens it again when the dictation ends, so the room does not hear what you dictate. It only opens it again if it was the one that muted it, and if you did not turn the sound off in the meantime. The switch is in **Configurações › Voz e vídeo › Ditado**, and it starts on.

**Wispr Flow, on the Mac.** `apps/desktop/native/dictation-watch.swift` finds the dictation. Every 100 ms it asks CoreAudio which processes are capturing the microphone (`kAudioProcessPropertyIsRunningInput`, macOS 14+) and writes `1` or `0` to stdout when Wispr (`com.electron.wispr-flow*`) joins or leaves the list. The binary is universal, built by `pnpm --filter @parrot/desktop native`, and ships in `Resources/dictation-watch`. Without it, in development, the feature stays quiet.

**An app that tells through the Mac.** CoreAudio cannot see the dictation of an app that keeps the microphone open between one dictation and the next. That app tells with a distributed notification of macOS: `<bundle id>.dictation.began` and `<bundle id>.dictation.ended`. The list of these apps goes in the build, in `REVOADA_DICTATION_APPS`, with the bundle ids separated by commas. If the app closes in the middle of a dictation, `dictation-watch` notices and the microphone opens again.

**An app that tells through the server.** This also works in the browser and outside the Mac. **Configurações › Voz e vídeo › Ditado** creates a dictation key (`POST /me/dictation-key`; the server keeps only the hash, in `dictation_keys`, one per person). The dictation app stores that key and calls `POST /dictation` with `{ listening }` each time the microphone opens and closes. The server passes the `dictation` event only to the connections of that person. While the microphone is open, the app repeats the call every 10 s. After 30 s without a call, Revoada opens the microphone on its own. The key only works on `/dictation`: it opens no session and reads nothing.

## Images and videos in the chat

A message takes up to 5 files: images (png, jpg, webp or gif, up to 10 MB) and videos (mp4, webm or mov, up to 100 MB), pasted, dropped on the chat or picked with the **+** button. The upload starts right away (`POST /uploads`, with a progress bar), and the message only goes when everything is up. A message with only files is valid.

The server writes the file as a stream to `ATTACHMENTS_DIR` (default: `attachments/`, next to the database), reads the size of images with sharp, and serves it in `/attachments/:file` with `Range`, so the video can seek, and with an immutable cache. An upload that did not become a message in 1 h is deleted. An image opens in a lightbox, and a video plays inline.

## Profile

**Configurações › Perfil** has the font of the name (11), the color of the name (11 gradients), the animated background of the card (11, plain CSS, off with `prefers-reduced-motion`), the frame of the photo (11), a banner (cropped to 1200×480 on the server), pronouns and a bio, with a live preview. The profile goes in `users.profile` (JSON), and the server checks the ids against the lists in `packages/shared`.

A click on someone in the list on the right, on the name in a message or on your own photo opens the card. The background becomes the nameplate of the person in the list, and the font, the color and the frame appear everywhere the name does. For a gallery of every option, open the app with `#profile-gallery` (`node scripts/e2e/profile-gallery.mjs`).

## Status

The panel at the bottom left shows the photo, the name with its style and the status. A click opens the status menu: a text of up to 60 characters and four states, **Disponível** (available), **Ausente** (away), **Não perturbe** (do not disturb) and **Invisível** (invisible). The status goes in `users.status` and `users.status_text` through `PATCH /me`, and reaches the others in the `user` event. Someone invisible leaves the online list and causes no presence event, but uses Revoada as usual.

## Entrance sound

Each person can upload a sound in **Configurações › Voz e vídeo** that plays for everyone when they join a voice room. The limits are those of the soundboard (8 MB, 30 s). The file goes to the `sounds` table with `personal = 1`, outside the shared soundboard, and `users.entrance_sound_id` points to it. Changing it replaces the previous one, and removing it deletes the file. The app of the owner plays it in the `soundboard` track that already goes to LiveKit and tells the server, which sends `soundPlayed` with `entrance: true`. Only the owner can play their own personal sound.

## Wellness reminders

The leaf in the bar of the voice room opens three independent reminders: drink water (15 or 30 min), stand up and stretch (30, 45 or 60 min) and gratitude (60, 90 or 120 min).

- **The setting belongs to the room, not to the person.** It is in the `wellness_settings` table, one row per room and kind. Whoever is in the room turns it on, turns it off or changes the interval with `PUT /voice/:id/wellness/:kind { enabled?, minutes? }`. The server answers 409 to someone outside the room and 400 to an interval outside `WELLNESS_MINUTES` (`packages/shared/src/wellness.ts`).
- Every change goes out in the `wellness` event, with the `settings` of the whole room (`nextInMs` for each kind) and the `change` with who made it. Everyone sees the same menu, and the room sees who turned it on. Someone who connects gets the `wellness` of each room right after `ready`.
- The timer runs on the server, one per room and kind. It starts when the room has people and the reminder is on, stops when the room empties, and restarts when someone changes the interval.
- When it is time, the server draws one of the sounds of that kind and sends `wellnessReminder`. **Everyone in the room hears the same sound**, each on their own headphones, outside the LiveKit track. Someone with the sound off only sees the written notice. If the soundboard is playing, it pauses and resumes from the same point (`pauseMusic` in `lib/soundboard.ts`).
- Each kind comes with one chime (`water`, `stretch` and `gratitude`, in `public/ui-sounds`). Whoever hosts can use their own: point `REVOADA_WELLNESS_SOUNDS_DIR` to a folder with `<kind>_<name>.mp3` files (mono, at -18 LUFS: `ffmpeg ... -af loudnorm=I=-18:TP=-3:LRA=11 -ac 1 -ar 48000 -c:a libmp3lame -q:a 5`). The server reads the folder when it starts, and a kind without a file keeps its chime.
- The routes of the previous app (`POST /voice/:id/wellness/:kind` and `POST /voice/:id/water`) answer 410 and ask to update. `PARROT_WELLNESS_MINUTE_MS` shortens the minute in development. Test: `node scripts/e2e/wellness.mjs`, which starts its own server.

## Scheduled sounds

The `scheduled_sounds` table says which soundboard sound plays, at what time in São Paulo (`time`, `HH:MM`) and on which days (`weekdays`, `0` is Sunday). With `until` empty, it plays at the exact time. With `until`, it plays once a day at a minute drawn between `time` and `until`. The draw comes from the id of the schedule and the date, so restarting the server does not change the minute of the day. Whoever is in a voice room hears it, except in do not disturb. Test: `pnpm exec tsx --test scripts/sound-schedule.test.ts`.

## Sounds of the app

The sounds are one family: real kalimba notes, in the same scale, with a low hum of bees under some of them. The files are in `apps/desktop/src/renderer/public/ui-sounds` (mono mp3 at 96 kbps, about 10 KB each), and the list is in `packages/shared/src/app-sounds.ts`.

- **Joining and leaving**: each person has a melody (`enter-N`), and leaving plays the same one backwards (`leave-N`). There are 24 melodies, given in the order people joined Revoada. The server sends the number in the `melody` field, and person 25 repeats the melody of the first. The room music plays no melody.
- **Wellness reminders**: water (`water`), stretch (`stretch`) and gratitude (`gratitude`).
- **Notices**: mention (`mentioned`), call to a bubble (`call`), knock on a bubble (`knock`), let in (`admitted`), poke (`poke`), raised hand (`hand`) and someone removed from the room (`removed`).
- **Controls**: microphone (`mic-on`, `mic-off`), hearing the room (`hear-on`, `hear-off`) and screen (`screen-on`, `screen-off`, the same for who shows and who watches).

All 64 files come from `scripts/sounds/build.py`, which builds everything from two public domain (CC0) recordings: the kalimba of the [Versilian Community Sample Library](https://github.com/sgossner/VCSL), which the script downloads and checks, and a [beehive recorded by Felix Blume](https://freesound.org/s/568553/), kept in `scripts/sounds/hive.mp3`. To change a sound, change the recipe and run `python3 scripts/sounds/build.py` (it needs `numpy`, `ffmpeg` and `curl`). Another version of `ffmpeg` can produce files that differ byte by byte and sound the same.

The app downloads the notices and the controls when you join a room, and each melody the first time it plays. The volume goes through the same output limiter as the soundboard.

## Browser version

The same app runs in the browser, at the address of the server: the server serves the build of the renderer (`apps/desktop/out/web`, made by `pnpm --filter @parrot/desktop build:web` with `vite.web.config.ts`). In the browser, `window.parrot` is a shim (`src/renderer/lib/web-shim.ts`): sign-in returns through `/#token=`, screen sharing uses the picker of the browser, shortcuts work only with the tab in focus, and an update is a reload. The Dockerfile of the server builds the web version in its own stage and serves it from `WEB_DIR`.

## Install on the phone (PWA)

The same address installs as an app on the phone, the tablet and Windows, with an icon, a window without the browser bar and an instant start.

- **Manifest and icons**: `apps/desktop/src/renderer/public/manifest.webmanifest` and `public/icons` (made by `pnpm icon` from `assets/icon.svg`, with a *maskable* version). The PWA meta tags go only in the web build, through the `apps/desktop/pwa/plugin.ts` plugin. The `index.html` of Electron stays without them.
- **Service worker**: `apps/desktop/pwa/service-worker.js`, with the precache list and the version filled in by the build. It keeps only the shell: `/`, the entry JS and CSS, icons and manifest. Navigation is network-first with the shell as a fallback. `/assets`, `/icons` and `/ui-sounds` are cache-first. API, WebSocket, avatars, soundboard sounds and attachments go straight through. Without a server, the app opens and says it did not reach the server.
- **New version**: the new service worker waits, and the app shows the same green notice as the desktop, with **Recarregar**. It checks every hour and each time the tab gets the focus. The notice only appears when the page is really on an old version: it asks the waiting worker which build it has, and stays quiet if it is the one running.
- **Installing**: on Android and Windows, the **Instalar a Revoada** button is in **Configurações › Sobre**, and a notice appears once on the phone. On the iPhone and the iPad, use Share › Add to Home Screen.

## Phone screen

Below 768px, and on a phone lying down (up to 500px tall, with touch), Revoada has one column and two tabs at the bottom: **Sala** (the room and its bubbles) and **Conversas** (the list of channels). Each channel opens in full screen with a back button.

- What does not fit in the bar (camera, sounds, games, wellness, spatial sound) is in **Mais**. The settings open as a list, and each item is a screen.
- Someone in a room always sees the call. When another screen covers the room, a strip at the top shows the room, who is in it, the microphone and the leave button.
- The safe corners of the device (`env(safe-area-inset-*)`) count at the top, in the composer and in the bar. Text fields go to 16px, because below that Safari zooms in on focus. The fields at the bottom of the screen move up with the keyboard (`lib/keyboard.ts`), and the page does not scroll.
- Holding a finger selects nothing on the phone, except what people copy: the text of a message, a card, the bio and the e-mail of a profile, a key and the text fields. Safari only obeys `-webkit-user-select`.
- The background is the same on every screen (`--rv-quiet`), equal to the color the page tells the device, so the edge does not change color. The page goes to the edge of the device, and says so to an app that opens it (`<meta name="tools-app" content="edge-to-edge">`, in the web build).
- The screen sharing button only appears when the browser offers screen capture (`getDisplayMedia`), which neither iOS nor Android does.

## The bottom bar of a phone app

A phone app that opens Revoada in a page of its own can draw the bottom bar with a piece of the system, such as the glass bar of iOS 26. Revoada names the places and the app draws them. The contract is in [`docs/pages.md` of Apiário](https://github.com/arvoreeducacao-oss/apiario/blob/main/docs/pages.md#the-bottom-bar).

- When the page starts with `window.toolsAppBar` in version 2 or later, it asks for the bar with `show` and never draws its own. In an ordinary browser, on Android and in an older app, the page draws a bar of glass with the same places. The lens slides to the chosen place and follows the finger. It keeps its size for a person who asks for less motion, and the glass is solid for a person who asks for less transparency.
- The places are **Sala**, **Conversas** with the count of what was not read, and **Mais** inside the room.
- The round button is always the search, so nobody opens the microphone by mistake.
- The button to join the room stays on the page, above the bar. Inside the room, the microphone takes its place.
- Every request carries `active` and `action`. Apiário 1.7.0 and older refuse a bar without one of them and draw nothing.
- A dialog, a menu, a channel or the talk of the room hides the bar, and closing it brings the bar back. The room keeps its place meanwhile, so nobody moves behind the sheet.
- `--tools-app-foot`, which the app sets, says how much of the foot the bar covers.

The places are in `lib/app-bar.ts`, the bar of the page is in `room/glass-bar`, and the test is `node scripts/e2e/phone-bar.mjs`.

## What a phone app shares into a conversation

A phone app that opens Revoada in a page of its own can hand over what the person shared from another app. Revoada asks for which conversation, and puts the text and the files in its composer. The person adds a message and sends it, so nothing goes out by itself.

- The app opens the address with `#share` at the end, or `#share=` and a mark of its own, so that two shares in a row are two addresses. Changing only the end keeps the page, so a call goes on.
- With `&to=<id of the conversation>` after it, as in `#share=7&to=general`, what was shared goes straight to the composer of that conversation. If the person does not have it, Revoada asks which one.
- The page tells the app which conversations there are with `{"type":"tools-app-recents","items":[{"id","title","at"}]}`. `at` is the time of the last message, in milliseconds, when the page knows it. Bubbles stay out, because they end. After a sign-out the list is empty.
- The page posts `{"type":"tools-app-share-ready"}` to `window.ReactNativeWebView` after the sign-in, and the app answers with the event `toolsappshared`, one part at a time in `detail`: `{kind:"text",text}`, `{kind:"file",name,mime}`, `{kind:"chunk",base64}` for the file before it, and `{kind:"end"}`.
- The limits are the ones of the composer: type, size and number of files in a message.

The code is in `lib/shared-content.ts`, `lib/share-talks.ts` and `components/ShareHost.tsx`, and the tests are `scripts/shared-content.test.ts`, `scripts/share-talks.test.ts` and `node scripts/e2e/phone-share.mjs`.

## The call in sight outside Revoada

A phone app that opens Revoada in a page of its own can show the call outside it, for example on the lock screen of the iPhone. Revoada tells the state and obeys the buttons, and the app draws them. In an ordinary browser none of this exists.

- The app puts `window.toolsAppRoom` in the page, with `show(room)` and `leave()`, and dispatches `toolsapproomready`.
- Revoada calls `show` when the person joins the room and on each change, with `title`, `people` (the names of the others), `since` (when the person joined, in milliseconds), `muted` and `connected`. On leaving, it calls `leave`.
- The app dispatches `toolsapproomcontrol` with `microphone` or `leave` in `detail` when the person taps one of its buttons.

The code is in `lib/host-room.ts` and `room/useHostRoom.ts`.
