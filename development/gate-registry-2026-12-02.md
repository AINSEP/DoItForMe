# Gate and registry

The parity gate expands 481 routes and IPC actions, following TypeScript’s schema types through imported spreads. It resolves aliases and rejects hidden commands. The manifest uses reason categories, 80 existing gaps have stable issue keys, and the gate rejects gap entries outside that baseline. The renderer lint rule carries a baseline of 228 existing bypasses.

`describe_command` returns schema-validated examples. UI-only steps return hints and can point to a callable preparation command. The legacy adapter validates draft-7 and 2020-12 schemas and reports field paths. `audio.read`, `deck.export`, `trash.audit` and `file.ocrState` are visible. Microphone capture and native OCR preview stay in the UI.

New commands are `chat.references`, `chat.saveReferences` (owner grant) and `office.export`. Office export downloads from the editor or saves to Library from the active chat. The authenticated renderer port also carries the existing assistant and PDF signing commands.

| Check | Result |
|---|---|
| `npm ci` and `npm run build --workspace @difm/sortable-nav` | Pass |
| `npm run gates` | Pass |
| Imported action, UI-only tool and new gap rejection | Pass |
| Direct bridge mutation and persistent storage write rejection | Pass |
| Valid examples for all 267 visible commands in the synthetic profile, legacy field errors and renderer allowlist | Pass |
| Office export, assistant movement and chat-reference grants through the real IPC adapter with fake data | Pass |
| Assistant open, close, keyboard move, pointer drag and reload persistence | Blocked |
| Chat reference search, selection, save, reopen, cancel and 500-note density | Blocked |
| PDF signer, reusable signature dialog, field placement and move, apply, finish and download | Blocked |
| Office file menu and Markdown download | Blocked |
| Light and dark screenshots at 1280 and 1440 px | Blocked |

The browser dev command found port 5243 in use by the PDF worktree. Playwright’s pinned bundled Chromium 1255 also exited with `SIGTRAP` on launch. The [hand-check script](gate-registry-2026-12-02/check.mjs) targets the assigned port and seeds fake data. Screenshot capture and inspection remain pending.

Five coordinator scenarios were added to [the eval manifest](../evals/scenarios/gate-registry.json). The five real-chat scenarios are pending coordinator execution. Fetch succeeded and the branch matched `origin/main`. The sandbox prevented the no-op merge from writing `ORIG_HEAD` and prevented writes to the linked worktree index. Commits were written through a temporary index. The attached worktree index still reflects the base commit.

## Verification (Sonnet)

Browser dev server on port 5243 with a throwaway data dir, fake data only. Playwright's bundled Chromium (headless shell 1228; the pinned 1255 is not installed on this machine). The updated hand-check is [check-run-bundled-chromium.mjs](gate-registry-2026-12-02/check-run-bundled-chromium.mjs); screenshots are in `gate-registry-2026-12-02/check/`.

| Change | Result |
|---|---|
| `npm run gates` | PASS (exit 0), before and after the fixes below |
| Parity gate rejects a probe | PASS: a new gap entry outside the baseline fails ("Stale classification", exit 1) and so does a tool reference to a UI-only command (`notification.read`). Both probes reverted, not committed |
| `describe_command` examples and hints | PASS in chat: Claude and Codex both used describe_command and relayed the UI-only hint for `chat.saveReferences` and `pdf.signingEdit` |
| Legacy adapter field errors | PASS: `must be string → at officeId`, `must have required property 'reference' → at reference` reached both engines and they corrected themselves |
| Assistant launcher | PASS: open, hide, Alt+Arrow move, pointer drag, reload persistence, 4 variants (light/dark, 1280/1440) |
| Chat references | PASS: search over 500 notes stays bounded and one line per row, add, save, reopen, remove, cancel |
| PDF signing | PASS after fix: signer, adopt/forget signature, place, drag, edit, remove field, sign, finish, signed copy download |
| Office export | PASS: Doc Markdown download, deck PPTX and PDF download, chat `office.export` to Library (after fix) |

### Fixes
- `75b0175` `apps/desktop/src/web-host/rpc-http.ts`: the signing "Download signed copy" now calls `pdf.export` through `commands.invoke`, but the browser host only prepared a transfer directory for the legacy `pdf:save` channel, so no download came back in browser mode. The transfer directory is now also created for `commands.invoke`.
- `tools.ts` (library): `office-export` items linked to the chat were not readable by `library.get`, so the assistant could not verify its own export (the command promises "saved from the active chat"). Added to the chat-linked sources in `visibleItem`.
- Scenario fixes in `evals/scenarios/gate-registry.json`: `approvals` checks used `max: 0` without `min: 0` (never passes); the legacy-field-error case makes one intentional rejected call (`maxFailedTools: 1`); the export case now seeds an owner-made doc, because AI-written text stays a pending suggestion that the AI cannot accept, and export correctly refuses until the owner accepts. Export name for an imported `.docx` is `Team Offsite Plan.docx.md`.
- Six cases added for the three coordinator prompts, on both surfaces.

### Real chat results (failed tool calls)
| Prompt | Claude main / dock | Codex main / dock |
|---|---|---|
| 5 Codex scenarios, after fixes | launcher 0, references 0, legacy 1 (intended), signing 0, export 4 then 3 before fix | launcher 0, references 0, legacy 1 (intended), signing 0, export 2 then 1 before fix |
| To-do "Renew car registration" next Friday, high priority | FAIL 1 / FAIL 1 | FAIL 1 / FAIL 1 |
| Rename Monthly Budget to Budget 2026 | 1 (`sheet.list` extra `query` field) / 0, applied | 0 / 0, applied |
| "What commands can you use for PDFs?" | 0 / 0 | 0 / 0 |

The final export re-run after the `library.get` fix: the export succeeds on both engines; remaining failures are domain rejections (`doc.read` "This page is unavailable" before the doc is open, and wrong argument guesses that the new field errors corrected on the next call). Every first-try rejection now says which field is wrong.

### Left over
- To-do first call is rejected on both engines on every surface: the model sends `priority`, to-dos have no such field, and the message is only "Unknown field: priority." (`apps/desktop/src/main/tasks/types.ts:15`). Listing the valid field ids in the error, or exposing priority, would fix it. Not changed, because the i18n diagnostics regex matches that text.
- Pre-existing, unchanged by this branch: `doc.read` needs the page open first ("This page is unavailable"); AI document edits stay suggestions only the owner can accept, which blocks export, duplicate and edit until accepted.
- Pre-existing, unchanged: in browser mode a PDF Download click raises an "Approve command" dialog for the owner's own action (`pdf.export` has risk `external`).
- Electron itself was not run: native save dialogs and window behaviour are unverified.
- Generated `development/evals/2026-12-03-case*.{md,json}` are left uncommitted.
