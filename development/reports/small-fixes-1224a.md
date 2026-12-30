# Small fixes 1224a

**1. The assistant could not see a saved picture.** `library.get` returned only details and text. Added `library.look`: same access check and refusal, type judged by bytes, resized to the PDF page's long edge by the existing sharp worker, SVG sent as PNG. The reply type moved to `@difm/contracts`; the documents adapters index now also exports the long-edge constant.
Tests: `library-look.test.ts`, `behavior-library-look.test.mjs`. Photos arrive as JPEG, pictures with transparency as PNG; over 64 MB is refused. A cancel stops the reply, but a resize already in the worker runs to its own time limit.
Not checked: a real engine reading the picture; HEIC decoding. The test run found no picture bytes in its profile, but it used a scripted engine.

**2. The refresh error never cleared.** A working refresh now clears that notice only. Test: `session-chats-errors.test.tsx` (failed before the fix).

**3. No way to retry a failed load.** The buttons say **Retry**, not "Try again": it is what other screens use and it is already translated. The memory list already had one; added it to the memory summary and the chat list.
Also fixed: action mode audit and settings, runtime details, the canvas, the worksheet list. Tests: the `load-retry.test.tsx` files.
Still without retry: downloaded plugin catalog (next to plugin screens held elsewhere), slide deck and asset picker (held), task dependency picker, chat history search (typing searches again), saved views list, and the open/load errors of custom pages, embedded editors and plugin pages.

**4. Dates followed the computer's language.** All listed places now use the app's locale, including the transcription approval size. `guards` and `check:quick` refuse a missing locale (`guard-locale.mjs`, with a fixture); run on the old files it reports the seven screen calls.

**5. The limit notice had no reset time.** Only the error event carries `resetsAtMs`. The notice adds "It was set to reset at …" (or "on …" with the date), so a saved chat read later is still true. Engine switching still recognises it. Test: `limit-notice.test.ts`.
The new sentences are English only, like the existing limit sentence. The time is in the app's locale and this computer's time zone.
Not checked: a real usage limit; how the notice looks on the phone.

**Not done for any part:** no hand-check in the running app and no AI chat tests. The retry and limit tests were not run against the old code.
Setup: Node 24; the expected Chromium build was mapped to the installed one with `PLAYWRIGHT_BROWSERS_PATH`; nothing installed for it. Ran as root.

Run on `96dcf04b` (this report is the only later change):

| Command | Exit | Counts |
| --- | --- | --- |
| `pnpm run gates` | 0 | 845 routes, 0 classification errors; 11 feature packages |
| `pnpm run guards` | 0 | passed |
| `pnpm run guards:fixtures` | 0 | passed |
| `pnpm run features:check` | 0 | 11 packages |
| `pnpm test` | 0 | 151 + 771 + 827 passed, 0 failed |
| `pnpm run tool-coverage` | 0 | 528 of 528 executable covered; 178 tests passed |
