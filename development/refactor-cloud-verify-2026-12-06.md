# Refactor Cloud verification — 2026-12-06

Cloud setup passed on Node `24.22.3` with pinned pnpm `10.33.2`. Guard adoption is blocked by eight strict complexity violations in the approved immutable source. The [guard runbook](quality/guards.md) requires coordinator resolution before adoption can proceed. No baseline was written or committed, and no guard threshold, scope, exemption, or frozen file changed.

## Commands and results

| Command or check | Result |
| --- | --- |
| Fetch and check out `codex/refactor` | `origin` fetched `f6ed64dc4f272b1baf125d16010f81a48de4de78`. This Cloud clone only tracked `origin/main`, so the local `codex/refactor` branch was created from the fetched commit. History is not shallow. |
| `bash scripts/codex-cloud-setup.sh` | Passed after the fixes below. Frozen install covered all 16 workspaces. Desktop main, preload, and renderer built. Package-manager caches used writable Cloud workspace paths. The image did not have privileged apt access, so optional headless Electron system packages were skipped. |
| `npm ci` and `npm --prefix apps/desktop run prebuild:main` | Both passed in the separate detached Cloud worktree at `54f30325068d0ac09dfc5d3582ff1889e9add6b9` using npm `11.19.1` and its original lockfile. The adoption source remained clean. |
| `pnpm run guards:capture /workspace/scratch/difm-post-r0a` | First run hit an unsupported static catalog expression. After the catalog reader fix, the scanner completed and capture exited `1` on eight strict findings. No `guard-baseline.json` was produced. |
| `pnpm run guards:fixtures` and `pnpm run gates` | Not run. The runbook puts both after the approved adoption commit, whose immutable SHA is required as `DIFM_GUARD_BASE` for first validation. No substitute or override was used. |
| Frozen-file comparison | All 13 design and canvas files were byte-identical to the adoption source. |

No automated test suites, evals, journeys, browser hand-checks, or Electron package builds ran. The setup build did not exercise an Electron launch or installers. Lockfile regeneration retained the existing Excalidraw/React and Jini/parse5 peer warnings. Vite warned about browser-externalized Node modules in published Jini code and large output chunks. These did not fail setup.

## Adoption scan counts

These are the candidate ratcheted findings printed by the scanner, **not** an adopted baseline. The eight strict failures are separate from these counts.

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
| `boundary/undeclared-difm-dependency` | 1 |
| `boundary/unmodeled-loader` | 8 |
| `boundary/unresolved-import` | 5 |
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
| `lint/sonarjs/cognitive-complexity` | 36 |
| **Total** | **1,702** |

The boundary scan covered 1,157 source files, 6,151 edges, 4,226 local edges, 28 plugin edges, and zero feature packages. Dependency-cruiser reported 1,422 modules and 201 circular edges. I18n covered 458 renderer files and 3,535 assembled catalog entries.

The failed capture stopped before printing file sizes. A read-only count using the same guard source scope and line-counting rule found **4 files over 500 lines** at adoption and **4** on the verification checkout. The four adoption files were `apps/desktop/src/main/local-services.ts` (882), `apps/desktop/src/main/chat-ipc.ts` (809), `journeys/sections.mjs` (639), and `evals/run.mjs` (534). The latter two were counted as source, not executed.

## Strict adoption blockers

Every row is a `lint/complexity` failure against the hard maximum of 10 in the specified adoption tree.

| Source location at adoption | Scope | Complexity |
| --- | --- | ---: |
| `apps/desktop/src/renderer/App.tsx:240:16` | Arrow function | 11 |
| `apps/desktop/src/renderer/components/ChatPanel.tsx:108:1` | `AssistantPane` | 11 |
| `apps/desktop/src/renderer/components/ChatPanel.tsx:224:1` | `AssistantChat` | 12 |
| `packages/messaging/src/event-messages.ts:31:61` | Async arrow function | 30 |
| `packages/messaging/src/inbound.ts:22:128` | Arrow function | 11 |
| `packages/messaging/src/outbound.ts:45:109` | Async arrow function | 13 |
| `packages/messaging/src/service.ts:83:19` | Async arrow function | 17 |
| `packages/messaging/src/webhook.ts:25:114` | Async arrow function | 11 |

Fixing those functions only on the candidate branch cannot make capture at the pinned SHA pass. The coordinator needs to resolve the strict blockers on an approved adoption source before capture can be retried. None of the strict findings was put in an allowance.

## Fixes committed on `codex/refactor`

- `db62ab2d` changes the setup script to keep the apt path for privileged environments and skip optional headless Electron packages when privileged apt is unavailable. It enables the Corepack pnpm shim in a temporary writable directory instead of the managed Node installation and enables Node's proxy support by default so Corepack can download the pinned version through the Cloud proxy.
- `db62ab2d` adds direct dev dependencies on `@types/node` `24.13.3` and TypeScript `5.9.3` to the commands, memory, and notes workspaces. The fresh isolated install exposed `TS2688` in commands. All three tsconfigs require Node types and all three workspaces run `tsc`. The lockfile changed only for those three importers and reused existing versions.
- `dde3c963` teaches the R0b static catalog reader to resolve quoted bracket lookups, which published `@jini-ai/ui` uses for shared translation terms. It still fails on dynamic or unresolved lookups. Both the npm adoption tree and the pnpm checkout then assembled the same 3,535 entries across two locales. No published Jini code or dependency versions changed.
