# Jini small modules, 2026-12-27

Branch `claude/jini-small-modules-1227`, on `main` with Jini 0.7.61. This follows [jini-small-modules-1223](jini-small-modules-1223.md). Gaps were read from the installed package sources.

| Module | Result | Reason |
| --- | --- | --- |
| web-search, deepgram-transcription, telegram | Already on Jini | Switched on 2026-12-23 |
| slack, discord, signal, whatsapp | Already on Jini | `main` bundles Jini's channel servers. The plugin folders hold only the manifest and guidance |
| browser-speech | Switched | See below |
| email | Kept | Cursor type and sender defaults |
| gmail | Left to PR #368 | An open draft already makes this swap |
| google-calendar | Kept | No server speaks the app's OAuth proxy protocol |
| home-assistant | Kept | No result cards, outcome messages or rejected-token error |

## Browser speech

`plugins/agent/browser-speech/audio-browser.mjs` now maps the app's provider onto `@jini-ai/voice/browser`. Jini owns recognition, language installation and playback. The composer takes Jini's capture object as it is.

Behaviour that differs:

- A recognition failure now shows Jini's wording for its cause. Before, push-to-talk showed a generic transcription failure, because it only reads Jini's error codes.
- Releasing the hold before the recognizer has started now discards the recording, as it does for the other microphone providers.
- A failure during a hold is no longer logged to the console before release. It is raised on release.
- With no voice chosen and no exact language match, a local voice for the same language now comes before the system default.

`voice.test.ts` pinned the removed `{ result, stop }` capture. It now pins the same behaviour on the capture object: starting stops spoken replies, release returns the words, and silence is reported. `audio-browser.test.mjs` is new.

## Kept: gaps in Jini 0.7.61

Paths are inside `@jini-ai/agent-plugins`.

- **email.** `email/inbox.mjs` returns `uidValidity:uid` text cursors. The app's channel port and `messaging_cursors` table hold integers. `email/credential.mjs` reads `fromName` and `defaultSubject` only from the pasted credential, and `email/smtp.mjs` falls back to a bare address and the subject "Message".
- **google-calendar.** `calendar/rpc.mjs` reads one access token from `JINI_CALENDAR_ACCESS_TOKEN` and has no `proxy_list` or `proxy_call`. `calendar/providers/remote/tools.mjs` names the tools `calendar_*_remote_*`, so saved tool permissions would not carry over.
- **home-assistant.** `home-assistant/inventory.mjs` and `controls.mjs` return rows and a status with no `view` card or `message`. `connection.mjs` handles `auth_invalid` like a dropped connection. The scene and script warning and the room names noted in the last report are now there.

No new app copy of Jini code was added. `@jini-ai/voice` is a new root development dependency at 0.7.61, so the plugin folder can resolve it.

Not tried: a real microphone, speech engine or browser voice, any account or service sign-in, and a packaged macOS or Windows build.

## Checks

Linux cloud container, Node 24, with `origin/main` at f6215521 merged.

| Check | Exit | Count |
| --- | --- | --- |
| `pnpm run gates` | 0 | |
| `pnpm run guards:fixtures` | 0 | |
| `pnpm test` | 0 | 2,055 passed, 0 failed, 0 skipped |
| `pnpm run tool-coverage` | 0 | 189 passed, 0 failed, 0 skipped |

The last commit before these notes removes one stale line from the error baseline. `gates` was rerun after it; the other three ran just before it.

Local setup only: the clone was fetched in full, `DIFM_GUARD_BASE` was `origin/main`, and Playwright was pointed at the installed Chromium build 1243 in place of the pinned 1255.
