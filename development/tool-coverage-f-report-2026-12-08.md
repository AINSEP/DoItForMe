# Group f tool coverage, 2026-12-08

Worked on `codex/rf-cov-f` from `1819cb6b12562108dfaf23849065c5d018b97be0` with guard base `910aa887ae81cd8b714d7655a9b59b2159320f5e`.

## Covered tools

| Flow | Tool IDs | Outcome verified |
| --- | --- | --- |
| Audio preferences | `audio.read` | Reads the changed playback speed and provider metadata without credential references. |
| Computer control | `computer.audit`, `computer.capabilities`, `computer.click`, `computer.double_click`, `computer.drag`, `computer.focus_app`, `computer.key`, `computer.list_apps`, `computer.list_windows`, `computer.propose_handoff`, `computer.read_clipboard`, `computer.screenshot`, `computer.scroll`, `computer.snapshot`, `computer.stop`, `computer.type`, `computer.wait_for` | Reports the inactive native session, refuses each operation without a grant, audits each refusal under its exact operation with no capture, and confirms stopped state. No desktop provider or OS grant is available in the browser fixture. |
| AINSEP and public web | `browser.ainsep_status`, `mcp__ainsep-browser__browser_list_tabs`, `web.fetch` | Reads compatible bridge metadata, calls the real delegated gateway and checks the metadata-only companion’s remote-error envelope, and rejects a private destination without a request hitting the decoy listener. No real tabs or public site are contacted. |
| Messaging | `messaging.connections`, `messaging.disconnect`, `messaging.pair`, `messaging.receipt`, `messaging.send`, `messaging.status`, `messaging.unpair` | Issues a pairing code visible to the owner only, reads a seeded receipt for the exact pair, refuses an unpaired send without a receipt, unpairs, and removes only the confirmed channel's stored account. No live channel credential or outgoing delivery. |
| Phone Inbox | `phone.decide`, `phone.detail`, `phone.list`, `phone.open`, `phone.stop` | Lists the exact stored runs, reads the selected transcript and opens its renderer route, rejects the stale review and refuses to stop a stored run with no live paired execution. Both records remain unchanged. |
| Recording | `recording.discard`, `recording.open`, `recording.prepareReview`, `recording.start`, `recording.status`, `recording.stop` | Confirms starting, records a browser-generated audio stream through the real MediaRecorder, checks saved WebM bytes and Library navigation, and trashes only the selected file. A second flow confirms sharing just the selected transcript with the current chat. No real microphone is used. |
| Website sign-ins | `logins.fill`, `logins.list`, `logins.save` | Saves synthetic credentials through the owner's masked card, reads summaries scoped to one origin, and returns typed unavailability without a live grant. Neither login is marked used. |
| Vault | `secrets.delete`, `secrets.list`, `secrets.requestCredential` | Answers the masked card with synthetic input, verifies redacted listing, and trashes the approved credential without changing the backup. |
| Security review | `security.inspect` | Returns the specific rule and guidance for the unsafe permission sample, with no finding for the safe decoy. |

## Bugs found and fixed

- `features/extensions/src/adapters/computer-use/session.ts:196` — Calls without a native session surfaced as internal incidents. They now yield the expected `DIFM_HUMAN_REQUIRED` refusal and still write the non-capturing audit row.
- `features/chat/src/tools/phone-commands.ts:40` — Stale phone reviews surfaced as internal incidents. They now yield `DIFM_UNAVAILABLE` without changing the review or either run.
- `features/messaging-notify/src/tools/messaging-settings.ts:41` — The destructive disconnect lacked a channel-specific confirmation. The card now names the disconnect and shows the channel ID before approval.

## Remaining exceptions and removed tools

None in Group f. No tool was removed. The test runner discovers `behavior*.test.mjs` and merges per-file evidence without overwriting another group's results. The allowlist change is exactly 46 line deletions.

## Verification

- Baseline `DIFM_GUARD_BASE=910aa887 pnpm run tool-coverage` passed with 577 catalog entries, 427 executable, 18 covered, 150 unavailable, 409 grandfathered, 0 failures. Group f accounted for 46 of the 409 exceptions.
- Final `DIFM_GUARD_BASE=910aa887 pnpm run tool-coverage` passed all 20 tests with 577 catalog entries, 427 executable, 64 covered, 150 unavailable, 363 grandfathered, 0 failures. Group f evidence went from 0 to 46 exact IDs and exceptions from 46 to 0. The separate demo claim gap for Chrome shared-tab snapshots was unchanged.
- `DIFM_GUARD_BASE=910aa887 pnpm run gates` passed. The static allowlist check reported 363 against 409, parity had 0 classification errors across 694 routes and IPC actions, and guard debt and storage counts did not increase. Feature conformance passed for 10 workspaces and the playbook check passed for 538 fixture names.
- `pnpm run guards:fixtures` passed, including the storage, diagnostics and demo metadata negative fixtures. No eval or demo cases ran.
