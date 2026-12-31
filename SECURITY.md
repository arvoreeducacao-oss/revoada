# Security

## How to report

Open the **Security** tab of this repository and choose **Report a vulnerability**. Only the maintainers of Revoada see it. Do not open a public issue, pull request or discussion about a flaw.

Say what you did, what happened and what you expected. A proof helps, but you do not need one.

## What matters most

- **Signing in.** An account outside `REVOADA_LOGIN_DOMAINS` that gets in, a session that works after it ended, or a bot key that works for someone else.
- **Hearing or reading the bubble of others.** Someone outside a bubble gets no voice, camera, screen or message from it.
- **A game that leaves its place.** A game of the store runs isolated. It must not reach the session, the routes of Revoada, the microphone without permission, or the internal network of whoever hosts.
- **An uploaded file.** A photo, sound, video or attachment that runs code in the browser of someone else or on the server.

## What is not a flaw

- Whoever hosts can read the database and the files. Conversations are not end-to-end encrypted.
- Whoever is in `PARROT_ADMINS` approves games and manages the channels.
- `PARROT_DEV_AUTH=1` lets people in without a password. It only works with `http` in `PUBLIC_URL`, for a development machine.
- The approval of a game covers its address. The owner of the site can change the game later.

## Versions

The fix comes out in the newest version.
