# Skill care verification

- External source and archive reviews report static findings by category. The file checks are limited by entries, bytes, and elapsed time between reads. A clean result says no findings were found in the files checked. Skills still use the existing install and capability approvals.
- Resumed chats now receive the current learned skill inventory in turn context. Explicit installed skill selection and automatic plugin guidance already read current state per turn.
- Skill groups use the existing composer discovery slot and one application settings record. A group resolves its members at turn planning. Dedicated file and terminal grants still require an individual imported skill selection.
- The Learning page's Tidy-up view uses the existing curator feed, review decisions, and undo. It shows the newest recorded changes first. A run with no changes produces no entry.

## Checks

- `pnpm install --frozen-lockfile` succeeded with the pinned pnpm 10.33.2. The environment's default pnpm rejected the locked dependency publication dates.
- `pnpm run build:workspaces` generated the workspace types needed by the quick check.
- `node --test features/extensions/src/adapters/skills/findings.test.ts` passed.
- `node --conditions=@difm/source --import tsx --test apps/desktop/src/main/desktop-agent-turn-policy.test.ts` reproduced the resumed-chat regression before the fix. All three tests passed after it.
- `node --conditions=@difm/source --import tsx --test features/extensions/src/adapters/skills/groups.test.ts` passed.
- `TSX_TSCONFIG_PATH=development/coverage/tsconfig.json node --conditions=@difm/source --import tsx --import ./apps/desktop/scripts/register-test-renderer.mjs --test apps/desktop/src/renderer/screen-states.test.tsx` passed.
- `pnpm run check:quick` passed for each part.
- `node --conditions=@difm/source --import tsx development/scripts/check-route-tool-parity.ts` classified 824 entries with zero errors.
- `DIFM_GUARD_BASE=origin/main node development/tool-coverage/allowlist.mjs` found no allowlist growth.
- `pnpm --filter difm-desktop run build:web` built the web host for the synthetic browser fixture.
- `node --disable-warning=ExperimentalWarning --test --test-name-pattern 'Skill groups save members|The skill catalog identifies compatibility' development/tool-coverage/behavior-e.test.mjs` passed both selected cases after fixes. It verified the import approval card, group commands, deletion approval, and keyboard selection in a narrow composer.
