# SQLite tool search — 2026-12-08

Starting revision: `2f95aa5014992e7e0343b5f8995249e324e5af4d` on `codex/search-sqlite`.
Guard base: `34fde596b32002c3f9a7d64961444fc1b6869e15`.

## Paths and change

- Main Chat and the Assistant side panel share the renderer `ChatPanel` in `apps/desktop/src/renderer/shell/WorkspaceChat.tsx` and the turn transport in `features/chat/src/react/chat-transport.ts`. Desktop IPC and browser AG-UI HTTP deliver turns to the same desktop chat host.
- Claude Code and Codex use the run-bound Jini bridge in `features/chat/src/adapters/chat-host.ts` and `chat-mcp-transport.ts`. Antigravity uses the inherited Jini bridge when its native MCP capability is available. Each bridge forwards `search_tools` to the run-authenticated Jini `/api/tools/search` route. The unbridged path does not publish DIFM `search_tools`.
- Fast/API exposes the same Jini handler directly to the provider. `apps/desktop/src/main/fast-api-executor.ts` supplies it, and `plugins/agent/fast-api/executor.mts` calls it with the same daemon URL and run bearer. Its startup descriptor list is not a search backend.
- In Jini 0.7.8, `host/run-tools.js` selects the authoritative `catalogFor` whenever it is supplied. The bridge reads that run's tool view. DIFM's `bindScopedCatalog` already used SQLite and still applies the same command and tool visibility filters.
- Jini's host type still requires `tools.catalog`, which it would use only without `catalogFor`. Removed the duplicate `desktopCatalog` and its memory store. The required fallback now builds a tools-only snapshot through the same `scopedDesktopCatalog` and `createDesktopSearchStore` as the run-scoped path. One process-local, in-memory SQLite index ranks with FTS5 `bm25(…, 6.0, 1.0)`. It switches snapshots before reading so results cannot cross scopes. The `[[DIFM search]]` enricher, authored descriptions, and existing intent synonyms are unchanged.

## Ranking

The headless Node integration test `development/tool-coverage/behavior-search-ranking.test.mjs` sends 29 phrases per turn through the real `search_tools` MCP handler with a synthetic engine and fresh browser profile. It tests normal and side-panel context through the shared AG-UI transport, not UI clicks. Phrases are short excerpts or paraphrases from existing eval scenarios and keyword maps. The fixture inspects model-facing JSON, checks argument signatures on schema-backed hits such as `navigation.open` and `note.append`, and rejects the marker and keyword-only text in discovery output. The command surface unit test independently checks that a keyword-only match is searchable but never returned as its description. Neither check makes a model call.

| Run (same figures in each context) | Top 1 | Top 3 |
| --- | ---: | ---: |
| Actual starting revision (run-scoped SQLite) | 27/29 (93.1%) | 29/29 (100%) |
| Controlled memory comparison at starting revision | 23/29 (79.3%) | 26/29 (89.7%) |
| Updated branch (shared SQLite) | 27/29 (93.1%) | 29/29 (100%) |

For the controlled comparison, the only temporary change was substituting the Jini memory factory for the SQLite factory in the generated run-scoped catalog. No tracked source was changed for that comparison, and the original SQLite baseline was measured separately. This keeps descriptors, keywords, view filtering, and queries fixed and does not imply that the old fallback actually served those chat turns. Memory missed `schedule.openRun` for “open the latest schedule run,” `pdf.rename` for “rename this PDF,” and `note.append` for “append this to my note.” SQLite returned all three in the top three.

## Verification

Cloud runtime: Node 24.22.3 and pnpm 10.33.2.

- `node --disable-warning=ExperimentalWarning --test development/tool-coverage/behavior-search-ranking.test.mjs` — baseline passed, memory comparison failed as expected on those three phrases per context, updated branch passed.
- `node --conditions=@difm/source --import tsx --disable-warning=ExperimentalWarning --test apps/desktop/src/main/commands/command-surface.test.ts` — 3 passed.
- `DIFM_GUARD_BASE=34fde596 pnpm run gates` — passed. The playbook fixture check emitted non-blocking Fontconfig cache messages.
- `pnpm run guards:fixtures` — passed, including storage, renderer, and debt negative checks.

No demo-script cases, evals, journeys, headed runs, or Mac runs. No Jini changes, new controls, parity changes, raised ceilings, new allowances, or baseline recaptures.

Jini behavior left unchanged: its run-catalog wrapper can append zero-score lexical matches from the already admitted descriptors after the SQLite-ranked results. Its signature formatter also omits schemas without top-level properties (for example, the `sidebar.move` discriminated union), for which `describe_tool` provides the schema. Neither behavior is another DIFM store. If strict BM25-only results with no lexical backfill or union signatures are desired, those are Jini follow-ups.
