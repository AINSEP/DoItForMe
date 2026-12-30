# Speed and editing batch

- Branch `feat/speed-and-editing-1223`
- Implementation head `2de0068c429b1e0e645b7ab703658718b4d5f81d`. This report follows in a report-only commit.
- Started at `3695a71b9b2d887d93fba0502f006d0c90421c4d` on `origin/feat/event-links-1222`.
- Merged `origin/main` at `6812938442e6cc1a1e2367ce05f334cc88a937c1` after [event-links PR #306](https://github.com/AINSEP/DoItForMe/pull/306) merged. The branch uses merge history.
- [PR #312](https://github.com/AINSEP/DoItForMe/pull/312) is a draft against `main`.

## 1. Stalls and incidents

- The main stall watchdog already records delayed main-thread ticks. Both the Skills UI and the assistant reach `bindSkillLearning.status`. It previously drained chat writes, loaded the entire conversation through Jini’s SQLite history store, redacted and upgraded each message, then looked up a review status. History transformations already yielded between batches. Status now reads only the matching completed reply’s identity, checks that it belongs to a visible chat with a preceding user message, and reads the existing status row. Proposal generation still reads the conversation when it needs the text.
- A cancelled review retains the visible failed review state without being logged as an extension failure. Ordinary failures still reach the reporter, and a reply without a review returns `null`.
- `vault.read-plugin-credentials` comes from the package declaration reader. That path reads manifests and already deduplicated repeated failures per plugin. Skill-only packages without a declared manifest now bypass that read. Unreadable declared manifests and invalid credential declarations still report incidents. The declaration path has no OS keychain call. The connection between the original run’s unavailable keychain and its recorded incidents remains unverified.
- `diagnostics.memory.get` delegates to the resource sampler. It already coalesces overlapping requests and caches a short-lived sample. Process inventory uses an asynchronous probe. Metrics can be unavailable, and probe failures produce a deduplicated incident and an unavailable snapshot. The diagnostics implementation was outside the edit scope. No native incident was reproduced.

The repeatable benchmark uses `DIFM_BENCH_SKILL_STATUS=1` with `apps/desktop/src/main/skill-status-storage.test.ts`. It loads 8,000 synthetic messages and compares the former transcript load and lookup against the new SQLite lookup. These are wall-clock measurements of the lookup paths, without chat write draining or the renderer.

| Trial | Transcript path | Reply lookup |
| --- | ---: | ---: |
| 1 | 2,750.10 ms | 3.89 ms |
| 2 | 2,217.19 ms | 14.00 ms |
| 3 | 2,225.92 ms | 3.85 ms |
| 4 | 2,410.38 ms | 4.79 ms |
| 5 | 2,258.31 ms | 3.78 ms |
| Median | 2,258.31 ms | 3.89 ms |

## 2. Assistant command inputs

- Clarified document edit field names, exact plugin installation metadata, task date format, memory proposal wording, and the schedule timing and token budget requirements. Schedule clock fields now check 24-hour `HH:mm`. Missing one-time prompt timestamps identify `input.timing.at` and the epoch-millisecond format.
- The command registry already validates inputs, and the published catalog already had an example conformance check. The table-driven check now verifies that authored examples survive publication and that the examples actually shown parse through the handler’s input schema. The synthetic home and Files contexts each checked 505 published examples across 525 exposed commands. The prose and handler review focused on tasks, documents, memory, schedules, views, and plugins. It was not a manual audit of every command description or private connector.

## 3. Page bindings and image commands

- Unknown built-in query names were already rejected by the binding schema. Task arguments already had a partial pre-save check. Creation, patching, and first save or pin now validate built-in query inputs and check selected result paths and slot shapes. Changes to parameters also recheck the affected binding. Errors name the command, slot, and selected path. Task-type-defined field values and connector or widget output that varies at runtime still rely on runtime resolution. Extending save-time checks to arbitrary connector output would require a stable published result contract.
- `media.rename` already stages a preview, and `files.rename` can directly rename a Library image by item key. `library.mediaReview` now lets the assistant request approval to apply a preview. The image must still be visible when the edit commits. Preview IDs survive assistant result redaction, and `media.undo` restores the previous revision. The browser fixture exercised the approval card, committed a rename, and verified undo against the same image.

## 4. Edit forms beside the content

- Deck style uses the slide inspector area, deck titles and Library or Folders item names edit inline, quick note details open beside the document or above it in a narrow workspace, and signing field settings open in the existing Fields sheet.
- The edit forms reuse their existing write commands and revision handling. Trash and finishing-signature confirmations remain modal. Escape closes the edit form and restores focus, including in the PDF viewer where the Fields sheet has its own Escape handler.
- Compared against the actual modal layouts in detached commit `ec2f5081`. Before and after screenshots for the Library rename, deck style, quick note details, and signing field settings are saved outside the repository in `speed-and-editing-screenshots`. Each has 760 px and 960 px light and dark captures. The screenshots show the file name input in the card, the deck form next to the slide, the quick note form in the editor layout, and the settings sheet while the PDF remains visible. The browser checks covered form opening and Escape focus return for all four, and saved an extension-preserving Library rename with Enter.

## 5. Media and date controls

- Library images and videos open in the installed Jini Lightbox. It provides fullscreen presentation, navigation through the current result page, and Escape focus return. Added zoom and a route back to the full file viewer. Calendar and schedule forms already used native date or datetime pickers. The previously plain To-do due date and signing date fields now share a native picker alongside keyboard entry. The To-do control preserves an existing time and offset when selecting a different day.
- Added `wavesurfer.js@7.9.9` for click-to-seek audio waveforms and `signature_pad@5.1.4` for fixed-width, smoothed signature strokes. Both load on use. Native playback remains available if waveform decoding fails or the recording exceeds 32 MiB. The browser fixture verified image zoom and navigation, video metadata, waveform seeking, a formatted signing date, and visible ink drawn with a mouse.

| Package | License | Published | Minified ESM | Gzipped ESM |
| --- | --- | --- | ---: | ---: |
| WaveSurfer 7.9.9 | BSD-3-Clause | 2025-06-28 | 29,163 bytes | 8,964 bytes |
| Signature Pad 5.1.4 | MIT | 2026-07-31 | 15,625 bytes | 4,700 bytes |

The sizes are isolated esbuild bundles. The locked packages passed the workspace install. Installed Jini versions stayed at their existing pins.

## Checks and remaining verification

| Check | Result |
| --- | --- |
| `corepack pnpm install --frozen-lockfile` with the workspace proxy enabled | Passed. The initial direct registry lookup failed. |
| `corepack pnpm run check:quick` | Ran before each successful push with Oxlint, tsrs, and the repository’s changed-file guards. Stale generated types after the main merge required rebuilding the affected workspace packages with tsrs. |
| Targeted Node tests for skill status, learning, and vault declaration reads | 17 passed, including the optional benchmark run and a default-sized rerun. |
| `node --import tsx --test apps/desktop/src/main/schedule-create.test.ts` | 3 passed after rebuilding the task package. |
| Targeted page binding, image review, and event-link context Node tests after the merge | 5 passed. The synthetic transport test also applied a staged rename after approval and undid it. |
| `behavior-command-conformance.test.mjs` | Passed again after the merge in both synthetic contexts. No published example failures or quarantined local commands. |
| Targeted Library viewer, PDF viewer, and signing page Node tests | 3 passed with the repository’s TSX config and renderer loader. |
| `node --conditions=@difm/source --import tsx development/scripts/check-route-tool-parity.ts` | 833 entries and zero classification errors. The touched parity entries describe only the dialogs moved inline. |
| Playwright browser fixture | Used the installed Linux Chromium after the bundled Chromium download returned a network-policy 403. Captures and interactions used synthetic data. The To-do form saved a keyboard-entered date, and choosing a different date preserved an existing time and offset. |

The separate full suite, real assistant prompts, and native macOS and Windows runs were outside verification. Real Electron traces are needed to confirm production stall frequency and memory or vault incident behavior. The browser fixture cannot establish physical trackpad feel, native platform codec coverage, or real-model first-call success rates. The private lessons tracker was unavailable in the Cloud workspace.
