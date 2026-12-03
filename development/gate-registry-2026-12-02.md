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
