# Refactor Cloud verification — 2026-12-06

Cloud setup passed on Node `24.22.3` with pinned pnpm `10.33.2`. The original adoption attempt found eight strict complexity errors, all reproduced under the old lint configuration. After the coordinator directed a source fix, the corrected tree passed strict capture. The [guard runbook](quality/guards.md) now pins adoption to `6df266481b0312ff1a37fdefc1eada68ef1a415c`. The reviewed baseline-only commit `bc7baabcffd2a7bfd1cbd93d00019f8495f75196` records 1,698 ratcheted findings. The guard fixtures and full gates passed using that commit as the trusted base. No guard threshold, scope, exemption, or frozen file changed.

## Commands and results

| Command or check | Result |
| --- | --- |
| Fetch and check out `codex/refactor` | `origin` fetched `f6ed64dc4f272b1baf125d16010f81a48de4de78`. This Cloud clone only tracked `origin/main`, so the local `codex/refactor` branch was created from the fetched commit. History is not shallow. |
| `bash scripts/codex-cloud-setup.sh` | Passed after the fixes below. Frozen install covered all 16 workspaces. Desktop main, preload, and renderer built. Package-manager caches used writable Cloud workspace paths. The image did not have privileged apt access, so optional headless Electron system packages were skipped. |
| `npm ci` and `npm --prefix apps/desktop run prebuild:main` | Both passed in the separate detached Cloud worktree at `54f30325068d0ac09dfc5d3582ff1889e9add6b9` using npm `11.19.1` and its original lockfile. The adoption source remained clean. |
| `pnpm run guards:capture /workspace/scratch/difm-post-r0a` | The initial run hit an unsupported static catalog expression. After the reader fix, capture exited `1` on eight strict findings and wrote no baseline for the original SHA. |
| `pnpm install --frozen-lockfile` and `pnpm --filter difm-desktop run prebuild:main` | Both passed using the pinned pnpm and lockfile in the clean detached worktree at `6df266481b0312ff1a37fdefc1eada68ef1a415c`. |
| `pnpm run guards:capture /workspace/scratch/difm-adopt-6df26648` | Passed with zero strict failures. Captured 1,698 findings. The snapshot was committed alone with per-rule counts. |
| `pnpm run guards:fixtures` | Passed against `DIFM_GUARD_BASE=bc7baabcffd2a7bfd1cbd93d00019f8495f75196`. The command confirmed edge, bind, cycle, rename, moved and increased debt, CSS, feature TSX, and lost and moved rationale diagnostics. |
| First `pnpm run gates` | Parity and tool checks passed. Renderer typecheck stopped with `TS2339` and `TS2345` because the live-document operation union still listed the removed `context` operation. |
| Second `pnpm run gates` | Typecheck and build passed. The rationale scan stopped at `ERR_UNKNOWN_ENCODING` when Node tried to encode a string input for a Git batch requested as binary output. |
| Final `pnpm run gates` | Passed against `DIFM_GUARD_BASE=bc7baabcffd2a7bfd1cbd93d00019f8495f75196`. Parity reported 601 routes and IPC actions with zero classification errors. The turn-one tool check, desktop typecheck and build, exact guard comparison, and playbook check (538 fixture names) all passed. The guard matched all 1,698 findings and reported four files over 500 lines on both trees. |
| Frozen-file comparison | All 13 design and canvas files were byte-identical to the original adoption tree as well as the corrected adoption tree. |
| Browser-mode HTTP smoke | The adoption tree's compiled web host served the renderer document with HTTP 200 on `localhost:5247` using throwaway user data. The interactive Chromium check could not run because the Cloud proxy returned HTTP 403 for Playwright's bundled Chromium download. |

No automated test suites, evals, journeys, or Electron package builds ran. The setup build did not exercise an Electron launch or installers. Lockfile regeneration retained the existing Excalidraw/React and Jini/parse5 peer warnings. Vite warned about browser-externalized Node modules in published Jini code and large output chunks. These did not fail setup.

## Adopted baseline counts

These are the ratcheted findings committed in the snapshot. The eight `lint/complexity` entries below are in separate, ratcheted scopes and are not the eight fixed strict failures.

| Rule | Findings |
| --- | ---: |
| `boundary/contracts-impure` | 18 |
| `boundary/core-to-plugin` | 2 |
| `boundary/legacy-feature-public-entry` | 2 |
| `boundary/legacy-feature-to-app-private` | 35 |
| `boundary/legacy-feature-to-feature` | 5 |
| `boundary/package-public-entry` | 4 |
| `boundary/production-to-testing` | 10 |
| `boundary/runtime-cycle` | 37 |
| `boundary/type-cycle` | 297 |
| `boundary/unmodeled-loader` | 8 |
| `boundary/unresolved-import` | 4 |
| `hooks/not-injected` | 873 |
| `i18n/catalog-placeholder` | 2 |
| `i18n/hardcoded-copy` | 78 |
| `i18n/missing-key` | 6 |
| `lint/complexity` | 8 |
| `lint/difm/dialog-close` | 1 |
| `lint/difm/icon-button-name` | 1 |
| `lint/difm/renderer-effects` | 220 |
| `lint/difm/theme-values` | 41 |
| `lint/max-depth` | 9 |
| `lint/max-lines-per-function` | 2 |
| `lint/no-empty` | 1 |
| `lint/sonarjs/cognitive-complexity` | 34 |
| **Total** | **1,698** |

The adoption scan covered 1,157 source files, 6,150 edges, 4,226 local edges, 28 plugin edges, and zero feature packages. Dependency-cruiser reported 1,425 modules and 201 circular edges. I18n covered 458 renderer files and 3,535 assembled catalog entries.

The capture reported **4 files over 500 lines**. They were `apps/desktop/src/main/local-services.ts` (882), `apps/desktop/src/main/chat-ipc.ts` (809), `journeys/sections.mjs` (639), and `evals/run.mjs` (534). The latter two were counted as source, not executed.

## Resolved strict adoption blockers

Every row failed the original `lint/complexity` check against the hard maximum of 10. The original ESLint configuration passed both the 50-line and cyclomatic-10 rules for all seven affected files after extraction, including the new helpers.

| Source location at the original SHA | Function | Before | After |
| --- | --- | ---: | ---: |
| `apps/desktop/src/renderer/App.tsx:240:16` | `useEffect` callback in `useChatDock` | 11 | 8 |
| `apps/desktop/src/renderer/components/ChatPanel.tsx:108:1` | `AssistantPane` | 11 | 10 |
| `apps/desktop/src/renderer/components/ChatPanel.tsx:224:1` | `AssistantChat` | 12 | 8 |
| `packages/messaging/src/event-messages.ts:31:61` | Async handler returned by `bindEventMessages` | 30 | 9 |
| `packages/messaging/src/inbound.ts:22:128` | Handler returned by `bindDecision` | 11 | 8 |
| `packages/messaging/src/outbound.ts:45:109` | Async handler returned by `bindOutbound` | 13 | 9 |
| `packages/messaging/src/service.ts:83:19` | Async handler returned by `bindPolling` | 17 | 10 |
| `packages/messaging/src/webhook.ts:25:114` | Async handler returned by `bindWebhook` | 11 | 10 |

None of the strict findings was put in an allowance.

## Fixes committed on `codex/refactor`

- `db62ab2d` changes the setup script to keep the apt path for privileged environments and skip optional headless Electron packages when privileged apt is unavailable. It enables the Corepack pnpm shim in a temporary writable directory instead of the managed Node installation and enables Node's proxy support by default so Corepack can download the pinned version through the Cloud proxy.
- `db62ab2d` adds direct dev dependencies on `@types/node` `24.13.3` and TypeScript `5.9.3` to the commands, memory, and notes workspaces. The fresh isolated install exposed `TS2688` in commands. All three tsconfigs require Node types and all three workspaces run `tsc`. The lockfile changed only for those three importers and reused existing versions.
- `dde3c963` teaches the R0b static catalog reader to resolve quoted bracket lookups, which published `@jini-ai/ui` uses for shared translation terms. It still fails on dynamic or unresolved lookups. Both the npm adoption tree and the pnpm checkout then assembled the same 3,535 entries across two locales. No published Jini code or dependency versions changed.
- `6df26648` extracts the dock focus fallback, reference-picker availability, chat loading notices, event admission and routing, decision normalization, outbound reply validation, polling guards and event shaping, and the webhook success predicate. The changes keep the original focus and rendering behavior, message checks, short-circuit order, delivery, and receipt handling.
- `a7750b0d` re-pins the tool and runbook to the strict-metric fix. The runbook now uses the detached tree's frozen pnpm install and its desktop prebuild.
- `958a7f02` removes the obsolete type-only `context` operation from the live-document union. Page control had already replaced it in the renderer and main exchange, but the merge kept the old union member. No producer sent it, and the fix leaves the live request and reply handling unchanged.
- `9fe0e34b` supplies UTF-8 bytes as Git batch input to the rationale guard, which still reads binary output according to Git's byte lengths. The fixture verifies that a lost non-ASCII rationale is reported and that an identical rationale moved to maintained source is accepted. No rationale checks or exceptions changed.
