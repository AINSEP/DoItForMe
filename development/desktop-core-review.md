# Desktop core review

The branch `fix/review-core-1222` was created from `origin/batch/codex-1222h` at `079b19fee3ce84926864620cb6aba7076048e1ea`.

## Results

1. The registry requires an individual card for state-bound or quoted reviews. The desktop service forwards that policy to the existing chat grant handler. An approved undo followed by a checklist entry for the same command input still requires a new card for the next item. Checklist reuse for a revision-bound command requires an explicit declaration that the input identifies the complete target. Task status confirmation and file download declare this. Ambient targets include the current undo turn, all items in Trash, the active Office item or page, and all eligible learning events in a reply. [Registry](../packages/commands/src/index.ts#L312) · [Desktop service](../apps/desktop/src/main/commands/service.ts#L44) · [Regression](../apps/desktop/src/main/commands/undo-approval.test.ts)
2. The undo command captures its turn, operation IDs and Trash preview at preparation. It checks them synchronously before taking the undo lock. An empty plan is checked too. The regression delays the lock and inserts a create for each caller type. A subsequent deliberate renderer undo still runs without a card. [Undo command](../features/admin/src/tools/activity.ts#L61) · [Undo lock](../packages/commands/src/index.ts#L555)
3. The composition begins explicit shutdown by disabling the window-close ports. The same composition test uses SQLite to exercise a normal window close and calls the port both during and after teardown. [Lifecycle](../apps/desktop/src/main/composition/lifecycle.ts#L49) · [Test](../apps/desktop/src/main/composition/lifecycle.test.ts)
4. Skill groups and Office catalog files now carry restored revisions through the inverse sequence. Notes use the same revision projection as these two paths so stale creates can be omitted from reviews across all three. The SQLite writes continue to use each feature's existing revision checks. [Revision projection](../packages/commands/src/inverse-revisions.ts) · [Skill groups](../features/extensions/src/adapters/skills/group-storage.ts#L115) · [Office files](../features/notes-office/src/tools/office.ts#L26) · [Notes](../features/notes-office/src/tools/edits.ts#L47)
5. The operation ledger and review observer preserve expiry separately from decline. The existing ledger column already accepts the value, and Activity already has an Expired label and filter. The legacy-schema test initializes the ledger twice and checks the old row, the new expired row and the observer decision. [Ledger and observer](../apps/desktop/src/main/commands/service.ts) · [Activity](../features/admin/src/react/Activity.tsx#L10) · [Regression](../apps/desktop/src/main/commands/agent-approval.test.ts#L112)
6. The base already combines the item names into one preview and requests approval once per undo invocation. The desktop-service test verifies two creations from one turn, a single approval, both inverses applied, and an empty repeat without a card. [Existing review text](../packages/commands/src/trash-review.ts#L11) · [Regression](../apps/desktop/src/main/commands/undo-approval.test.ts)

## Other revision checks

- Task creation has no registered inverse. Task edit recovery uses its own captured task snapshot. [Tasks](../features/tasks/src/tools/records.ts#L33) · [Task edit](../features/tasks/src/tools/task-edits.ts#L13)
- The chart data inverse restores the exact stored spec. Canvas add and move compare presence and bounds. Chart save and duplicate lack a revision-gated creation inverse. [Charts](../features/admin/src/adapters/saved-charts.ts#L96) · [Canvas](../features/admin/src/adapters/playground-canvas.ts#L50)
- Deck creation and slide edits use the deck's separate edit history. Embedded Office content inverses check the history entry's revision, while Office catalog inverses check the record revision. [Deck commands](../features/documents/src/tools/slides/tools.ts#L223) · [Embedded editor undo](../features/views-design/src/adapters/views/embedded.ts#L341)
- `schedule.create` covers reminders and scheduled jobs. It and `schedule.update` have no registered inverses. [Schedule commands](../features/tasks/src/tools/schedules.ts#L96)
- Memory commands do not record a registry creation inverse. Learning edits to already applied memories are manual events outside the original reply group. Their own undo restores the prior text and removes the edit from the later-applied check. [Learning edit and undo](../features/learning/src/adapters/changes.ts#L16) · [Later edit check](../features/learning/src/adapters/store.ts#L35)

## Verification

The regressions first failed on checklist reuse, the empty-plan race for both caller types, database access after teardown, skill group and Office revision chaining, stale approval preview, and expired ledger state. The multi-item review behavior already existed.

```sh
NODE_USE_ENV_PROXY=1 corepack pnpm install --frozen-lockfile
corepack pnpm run build:workspaces
TSX_TSCONFIG_PATH=$PWD/development/coverage/tsconfig.json node --conditions=@difm/source --import tsx --import ./apps/desktop/scripts/register-test-renderer.mjs --disable-warning=ExperimentalWarning --test apps/desktop/src/main/{commands/agent-approval,commands/undo-approval,composition/lifecycle,delete-cards,skill-groups}.test.ts
DIFM_GUARD_BASE=origin/batch/codex-1222h corepack pnpm run check:quick
node --import tsx development/scripts/check-approval-freshness.mts
git diff --check
```

The pinned install and workspace build passed. The five focused files passed all 58 tests. Quick lint, type checking and the Jini check passed. The quick guard compares against `origin/main` and reports two inherited rationale findings in `evals/lib/app-session.mjs` and `evals/lib/demo/cloud-engine.mjs`. The approval freshness guard covered 92 declarations. The same changed-file scanner returned zero findings against the requested base.

```sh
node --input-type=module -e 'import { changedFiles, root } from "./scripts/changed-files.mjs"; import { quickFindings } from "./development/scripts/lib/guard-quick.mjs"; const base = process.argv[1]; const findings = await quickFindings(root, base, changedFiles(/./u, base)); for (const finding of findings) console.error(finding); console.log(findings.length + " findings against " + base); process.exitCode = Number(findings.length > 0);' origin/batch/codex-1222h
```

Review the explicit input-target declaration policy for any additional revision-bound commands that should support checklist approval. The pinned Jini tool registry provides approval policy and forward batch chaining. App inverse projection and shutdown ownership remain app-specific. A real Electron run is still needed to observe operating-system quit ordering with an active recording and to confirm the rendered approval and Activity states on screen.
