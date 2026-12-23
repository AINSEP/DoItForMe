# Memory portability review

Base `d9f6faef335d9214b360f95fc498dbce3e2370ff`. Branch `feat/memory-portability-1222`.

## 1. Bounded recall

The desktop turn planner appends a memory digest to prompt context when entries are available. Skill learning, OCR vision, and phone turns skip that digest. Selected skill instructions load separately when a skill is named in the request. See `apps/desktop/src/main/desktop-agent-turn-policy.ts:188`, `:234`, and `:304`.

The existing digest already caps its heading, guidance, and complete JSON-quoted entry lines at 2,200 UTF-16 code units and eight entries. It chooses accepted global and current-conversation memories, ordered by pinned status, query relevance, and recency. The search command queries the store independently. See `packages/memory/src/recall.ts:8`, `packages/memory/src/memory.ts:21` and `:94`, and `packages/memory/src/sqlite.ts:63`. This branch keeps that renderer and ranking.

`features/chat/src/adapters/memory.ts`, `features/chat/src/tools/memory-actions.ts`, and `features/chat/src/react/MemoryPage.tsx` show the same global empty-query usage on the Memory page and in `memory.summary`. The read leaves recency alone. The adapter omits whole lines affected by vault redaction so the delivered digest stays within the existing limit. Review the choice of a global baseline for both surfaces because usage varies by query and conversation. The app mirrors the limit as display metadata until the recall API exposes its budget.

## 2. Export and 3. import

The review found workspace archives and individual Library file transfers. See `features/admin/src/tools/backups.ts:36`, `apps/desktop/src/main/composition/slices/admin.ts:22`, and `apps/desktop/src/main/composition/bridges/library-files.ts:66`. The Learning feed derives approved memories from the same saved rows and tracks learned skills separately. See `features/learning/src/adapters/service.ts:13` and `features/learning/src/adapters/skill-changes.ts:20`.

Both portability parts stopped at shared capabilities and permission decisions. The published note store provides Markdown front matter, stable IDs, and ordinary upsert. Safe re-export over a previously owned copy requires a conditional replace API. The current desktop picker grants individual paths, and the browser host returns uploaded files or stages a single download in `apps/desktop/src/web-host/browser-ports.ts:21`. Decide how a person grants folder access on each surface before wiring the import preview or assistant review. The Markdown round-trip contract depends on the same export work. The existing Learning group undo covers a chat reply in `features/learning/src/adapters/changes.ts:52`. A portability batch will need its own transaction and undo contract. The draft pull request records the requested capabilities.

## 4. Exact wording duplicates

`packages/memory/src/sqlite.ts:17` used literal text. `features/chat/src/adapters/memory-duplicates.ts` folds case, whitespace, and punctuation within the same kind and conversation scope. The act of saving equivalent wording keeps the original ID and pin. A manual save can accept an equivalent pending suggestion. Assistant proposals report an existing match and preserve its wording and review state. Edits reject collisions with a different record. Punctuation between words separates tokens, apostrophes within words are ignored, and word order and symbols are significant. Existing rows remain in place. The adapter runs the comparison and write in one SQLite transaction.

Trash restore uses the same comparison in `apps/desktop/src/main/composition/bridges/admin-trash-workspace.ts` and `features/admin/src/adapters/trash/sql.ts`. New snapshots carry the original conversation scope. Older snapshots use their previous global default. A conflicting snapshot stays in Trash.

## Verification

- `pnpm install --frozen-lockfile` with the ambient pnpm failed its release-age policy. `corepack pnpm@10.33.2 install --frozen-lockfile` hit registry DNS. `npm exec --yes --package=pnpm@10.33.2 -- pnpm install --frozen-lockfile` passed without changing the lockfile.
- `npm exec --yes --package=pnpm@10.33.2 -- pnpm run build:workspaces` passed and supplied the workspace declarations. Early `check:quick` attempts caught an updated import line and missing declarations. The subsequent checks passed.
- `node --conditions=@difm/source --import tsx --test apps/desktop/src/main/memory/memory.test.ts` passed five focused tests against in-memory SQLite.
- `npm exec --yes --package=pnpm@10.33.2 -- pnpm --filter difm-desktop run build:web` passed. `TMPDIR="$PWD/.difm-integration" node --disable-warning=ExperimentalWarning --test --test-name-pattern='^Memory proposes|^Memory summary' development/tool-coverage/behavior-e.test.mjs` passed two cases using the synthetic browser fixture.
- `npm exec --yes --package=pnpm@10.33.2 -- pnpm run check:quick` and `git diff --check` passed.

A real desktop run can verify the usage line at narrow widths, keyboard use on the Memory page, and how enabled engines receive the bounded context on actual turns. Native folder permission prompts and a Markdown round trip await the portability work.
