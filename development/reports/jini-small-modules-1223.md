# Jini small modules, 2026-12-23

Branch `feat/jini-small-modules-1223`, built on the Jini 0.7.49 branch. Twelve app plugins were compared with the published `@jini-ai/*` 0.7.49 copies. A plugin was switched only when everything it does today still works with the same or stronger protection.

| Plugin | Result | Reason |
| --- | --- | --- |
| web-search | Switched | Same search, limits and filtering |
| deepgram-transcription | Switched | Same endpoint, limits and segments |
| telegram | Switched | Same tools, cursor, files and voice notes |
| browser-speech | Kept | Recognition errors collapse into one |
| slack, discord, signal, whatsapp | Kept | A send with no answer is no longer recorded |
| email | Kept | Cursor means something else |
| gmail | Kept | Drafts cannot take files |
| google-calendar | Kept | No matching Jini server |
| home-assistant | Kept | Grant warning and room names are lost |

## Switched: before and after

### Web search (`@jini-ai/agent-plugins/web-search`)

Jini publishes this as a host tool, so `apps/desktop/src/plugin-hosts/web-search.mjs` serves it as `web.search`.

| Item | Ours | Now |
| --- | --- | --- |
| Tool and inputs | `web.search`: query, provider, limit, allowDomains, denyDomains | Same. Jini's `connectionRef` is filled by the host and not offered |
| Provider order | DuckDuckGo by default, Brave when chosen | Same |
| Limits | 400 characters, 75 words, 10 rows, 20 domains, 8 s, 1 MB, 7,000 bytes | Same |
| Result | title, url, snippet, source fields | Same |
| Private addresses | Local names and IP literals dropped | Same |
| Network | Two fixed endpoints, redirects refused | Same, enforced by the host's transport |
| Errors | Specific sentences | Unreachable and timeout are the same. Rate limiting now reads "Search provider returned HTTP 429." A human check has its own sentence |
| Credential | `DIFM_PLUGIN_API_KEY` | Same, removed from the process environment at start |
| Approval | None (read only) | None |

The bundled server includes Jini's MCP runtime, about 900 KB, with third-party notices.

### Deepgram (`@jini-ai/voice/providers/deepgram`)

| Item | Ours | Now |
| --- | --- | --- |
| Where it runs | Child process | Desktop host |
| Input | File path, name, MIME, size | Bytes read by the host after the same size check |
| Limits | 100 MiB, 16 MiB reply, 165 s, 900,000 transcript characters | Same |
| Result | Timed segments with speaker numbers, empty for silence | Same |
| Errors | Named Deepgram and suggested a fix | Shorter wording. The hints to rotate the key and to try a WAV copy are gone |
| Credential | Child environment | Stays in the host |
| Approval | Card per file | Same |
| Turning the plugin off mid-upload | Child ended | Host aborts the upload |

The recording is now held in memory during the upload instead of streamed from disk.

### Telegram (`@jini-ai/agent-plugins/telegram`)

| Item | Ours | Now |
| --- | --- | --- |
| Server tools | inspect, receive, deliver, attach, audio | Same names, not offered to the assistant before or after |
| Limits | 50 updates, 512 characters in, 2 MiB voice, PDF, CSV or PNG up to 350,000 base64 characters | Same. Text over 4,096 characters is now refused before any request and recorded as uncertain, not as a permanent failure |
| Cursor | Telegram update ID | Same, so saved cursors continue |
| Inbound | Private, non-forwarded text and voice | Same |
| Replies | `requestReply` prompt, no threads | Same |
| Delivery results | delivered, permanent, no effect, uncertain | Same |
| Errors | Generic at the app boundary | Generic |
| Webhook | Refuses a bot with a webhook | Same |
| Reconnecting | Next poll | Next poll |
| Credential | Tool argument | Environment of one process per call (`createPluginStdioCaller`), removed at start |
| Approval | The app's card or reply rules | Same, plus a one-use grant bound to receiver and content. The server refuses a write without its marker |
| Disable, disconnect, quit | Idle process kept up to 5 minutes | The running process is ended |

Each poll now starts a process, about every ten seconds while a recipient is paired or pairing.

Card-free sends are unchanged: replies and scheduled results go through the same outbound function, which is the only caller that can create a grant.

## Kept: gaps in Jini 0.7.49

Paths are inside the installed packages.

- **browser-speech.** `@jini-ai/voice` `dist/browser/web-speech-capture.js:46` turns every recognition error, including a missing language pack and a refused microphone, into `recording-failed`. `speech-synthesis.js:29` picks the default voice without looking at the browser language.
- **slack, discord, signal, whatsapp.** A send that gets no answer returns `uncertain` from an empty `catch`: `slack/connector.mjs:124`, `discord/channel.mjs:94`, `signal/connector.mjs:194`, `whatsapp/channel.mjs:97`. Ours throws the error's class so the app records it (`plugins/agent/slack/send-failure.test.mjs`). Also, `whatsapp/webhook.mjs:4` adds a 32 KiB body limit that ours does not have.
- **email.** `email/rpc.mjs:61` and `email/inbox.mjs:78` use a `uidValidity:uid` text cursor. The app saves numbers. Jini also sends from a bare address with subject "Message" (`email/smtp.mjs:63`, `:85`).
- **gmail.** `gmail/tools.mjs:33` and `:35` give create and update draft no `files`. `gmail/drafts.mjs:125` refuses to rewrite a draft that has attachments.
- **google-calendar.** `calendar/providers/remote/tools.mjs:74` offers `calendar_*_remote_*` tools as a host contribution. There is no server with our `calendar.*` names or the OAuth proxy protocol.
- **home-assistant.** `home-assistant/inventory.mjs:104` lists a scene or script grant by name alone, without the warning that it can affect several devices. `inventory.mjs:72` returns devices without room names.

## Cleanup

`development/jini-queued.json` lost the entries for modules already on Jini (voice UI, microphone capture, notifications, mcp-oauth, storage, sortable-nav, file reader, image and video generation, Higgsfield) and for the three switches. The rest carry their real reason. `apps/desktop/src/main/audio.ts` stays queued: it does not use Jini.

Stale entries were removed from the app-local allowlist and the error baseline. No allowance was added or raised.

`plugin-files.test.ts` and `plugin-recipes-contract.test.ts` needed no change, because both read Gmail, which stays. No removed module had tests of its own.

## Checks

Run on the final code with `origin/main` (including #316) merged.

| Check | Exit | Count |
| --- | --- | --- |
| `pnpm run gates` | 0 | |
| `pnpm run guards` | 0 | |
| `pnpm run guards:fixtures` | 0 | |
| `pnpm run features:check` | 0 | |
| `pnpm test` | 0 | 1,477 passed, 0 failed, 0 skipped |
| `pnpm run tool-coverage` (every file) | 0 | 177 passed, 0 failed, 0 skipped |

Tool coverage ran before the last merge of `main`, which changed no files.

Lines: 866 removed and 550 added before this report. 13 plugin files (720 lines) are deleted.

Not run: AI evaluation, scripted journeys, any sign-in or real service, and a packaged macOS or Windows build. A packaged build is the first place Telegram's server would load Jini's MCP runtime from inside the app archive.
