# Tool behavior coverage — Group e, 2026-12-08

Branch `codex/rf-cov-e` started at `1819cb6b12562108dfaf23849065c5d018b97be0`. Trusted guard base: `910aa887ae81cd8b714d7655a9b59b2159320f5e`.

## Coverage

| Measure | Before | After |
| --- | ---: | ---: |
| Group e exceptions | 65 | 0 |
| All grandfathered exceptions | 409 | 344 |
| Covered executable tools | 18 | 83 |

The live baseline had 577 catalog entries, 427 executable tools, 150 unavailable entries, and zero gate failures. Group e checks live in `development/tool-coverage/behavior-e.test.mjs`. The runner discovers all `behavior*.test.mjs` files and combines their evidence without letting one file overwrite another. The allowlist changed by exact deletions only.

## Covered IDs

- Assistant (4): `assistant.close`, `assistant.move`, `assistant.open`, `assistant.toggle`.
- Chat (14): `chat.agents`, `chat.create`, `chat.delete`, `chat.excludeAgentPlugins`, `chat.getSelection`, `chat.history`, `chat.list`, `chat.openPendingApproval`, `chat.pendingApproval`, `chat.references`, `chat.rename`, `chat.rescanAgents`, `chat.search`, `chat.setSelection`.
- Memory (4): `memory.delete`, `memory.pin`, `memory.propose`, `memory.search`.
- Pages (16): `page.click`, `page.context`, `page.create`, `page.fill`, `page.find_elements`, `page.highlight`, `page.list`, `page.manage`, `page.pin`, `page.pluginAccess`, `page.preview`, `page.rename`, `page.scroll_to`, `page.select_option`, `page.undo`, `page.update`.
- Plugins (16): `plugin.callRead`, `plugin.control`, `plugin.describe`, `plugin.enable`, `plugin.install`, `plugin.list`, `plugin.load`, `plugin.prepareInstall`, `plugin.readFile`, `plugin.readNotes`, `plugin.remove`, `plugin.removeImprovement`, `plugin.saveImprovement`, `plugin.saveNotes`, `plugin.search`, `plugin.searchLocal`.
- Skills (9): `skill.catalog`, `skill.create`, `skill.fileRead`, `skill.fileWrite`, `skill.import`, `skill.learned`, `skill.read`, `skill.search`, `skill.terminal`.
- Templates (2): `template.install`, `template.search`.

Each covered ID is called through the fixture's real MCP command path. Chat approval checks verify the no-card and resolved-card behavior, and the fixture responds to real in-chat approval requests through the renderer's owner-decision transport. The template install check verifies the review payload without applying the human-only Add to Custom step. The scoped plugin calls stop at the connection or run-policy boundary without invoking a provider. Skill terminal coverage uses an offline fixture executable with one supported argument and checks that an undeclared executable is refused. Wherever state could be changed on the wrong target, the checks keep a separate record, file, control, or package as a decoy.

## Bugs reproduced and fixed

- Replacing a chat's plugin exclusion list could not remove past entries, so an empty reset silently did nothing. Explicit replacements now save the requested list, and in-flight turns merge only newly added exclusions. `features/extensions/src/adapters/plugins/auto-plugin-runs.ts:47`.
- The only select handle in the publication table referred to a retired calendar control. The existing memory draft's Kind dropdown is now published, and selecting it leaves Scope unchanged. `apps/desktop/src/renderer/page-publication.ts:17`, `features/chat/src/react/MemoryEditor.tsx:32`.
- Secret redaction hid the staged plugin's `token` in the MCP response, so it could not be passed to `plugin.install`. The agent now receives a typed `installRequestId` while the renderer's `token` shape, staged digest validation, and approval remain intact. `features/extensions/src/tools/plugins/catalog.ts:51`, `packages/contracts/src/plugins.ts:19`, `apps/desktop/src/main/plugins/ipc.ts:43`.
- Missing plugin connections and disallowed control runs surfaced as generic tool errors. Reads preserve the typed owner-action refusal and controls return a typed unavailable result at the initial check when the run's write policy forbids dispatch. `features/extensions/src/adapters/plugins/scoped-controls.ts:70`, `features/extensions/src/adapters/plugins/scoped-controls.ts:104`, `features/extensions/src/tools/plugins/invoke.ts:74`.

## Verification

- Baseline `DIFM_GUARD_BASE=910aa887 pnpm run tool-coverage` passed with 409 grandfathered exceptions and zero failures.
- Final `DIFM_GUARD_BASE=910aa887 pnpm run tool-coverage` passed all 27 checks, including 18 Group e flows. The catalog remained at 577 entries with 427 executable and 150 unavailable. It reported 83 covered, 344 grandfathered, and zero failures. The existing Chrome-share demo capability gap was unchanged.
- `DIFM_GUARD_BASE=910aa887 pnpm run gates` passed, including the shrink-only allowlist check, parity, transport, lint, type checks, builds, feature conformance, guards, and playbook checks.
- `pnpm run guards:fixtures` passed.
- No headed runs, demo-script cases, evals, or journeys were run. No Jini dependency or code was changed.

Remaining Group e exceptions: none. Removed tools: none.
