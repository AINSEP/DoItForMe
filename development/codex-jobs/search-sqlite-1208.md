# Brief: every tool search uses SQLite FTS5 + bm25 (2026-12-08)

## Problem
`apps/desktop/src/main/commands/catalog.ts` has two catalogs:
- `scopedDesktopCatalog` (used at `desktop-chat-main.ts:124`) uses `createDesktopSearchStore()`, which is SQLite FTS5 with bm25 ranking. Good.
- `desktopCatalog` (used at `desktop-chat-main.ts:148` as `catalog:`) uses `createMemoryCatalogStoreFactory({})`. Jini's memory backend only counts matching terms, with no FTS5 and no bm25 weighting (id 6.0, indexed description and keywords 1.0). Tovu confirmed this is weaker ranking than Tovu's.

## Do
1. Find every path the chat and side panel use to answer `search_tools`. List them in the report.
2. Make every one of them use the SQLite store factory (`createDesktopSearchStore` / `createSqliteCatalogStoreFactory` from `@jini-ai/registry/tool-catalog-builder/sqlite`). Keep the keyword enricher (`[[DIFM search]]` marker) so keywords stay indexed and hidden from the model. If `desktopCatalog` is dead or duplicated, remove it rather than keep two catalogs.
3. Confirm the `search_tools` hits still carry `signature`, and that the model never sees the keyword text after the marker.
4. Add a deterministic ranking test: at least 25 real user phrasings, taken from the keyword maps and the eval scenarios (for example "put this on my calendar", "move Files above Tasks", "undelete my note", "add a signature field on the last page", "open stickies"). Each must have the expected command in the top 3. Report the top-1 and top-3 rates before and after the switch.
5. Do not edit `@jini-ai/*`. If a Jini change is needed, write it in `development/`.

## Report
Write `development/search-sqlite-report-2026-12-08.md` with the paths found, the change, and the top-1 and top-3 rates before and after.

## Rules (all DIFM Codex jobs)
- You may run unit/integration tests (Vitest, Node) in this Codex Cloud sandbox. Do NOT run demo-script cases, `pnpm run evals`, or `pnpm run journeys`. No headed runs, no Mac.
- No Jini (`@jini-ai/*`) edits; report needed Jini changes in your report. No OS keychain or safeStorage.
- Iron rule: any user control you add or change keeps a registry command and a `development/parity/route-tool-parity.json` entry.
- Gates: `DIFM_GUARD_BASE=34fde596 pnpm run gates` and `pnpm run guards:fixtures` must pass. No raised ceilings, new allowances or recaptured baselines.
- Push only your own branch. Never push main or codex/refactor.
- Report: what you ran, before/after output, shas, anything left.
