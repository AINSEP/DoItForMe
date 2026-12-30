# Jini 0.7.47 migration

Branch `chore/jini-0747-1222` starts at `1713ae6a` on `batch/codex-1222h`. The settings work was integrated in the two-parent merge `672ed0b5`. The pull request is [draft #303](https://github.com/AINSEP/DoItForMe/pull/303).

## Package upgrade

- All 125 Jini dependency declarations across the inspected manifests are pinned to `0.7.47`, including the calendar manifest's approved one-line change and the storage adapter's new dependency. Pinned pnpm 10.33.2 generated `pnpm-lock.yaml`.
- `apps/desktop/src/renderer/shell/WorkspaceChat.tsx` loads the conversation list stylesheet before the admin dock stylesheet. `features/tasks/src/react/schedule/SchedulesPage.tsx` imports the header menu stylesheet next to its component. The app does not render `LoadFailureNotice`, so no load-failure stylesheet was loaded. The host Settings tab drops its old execution-mode subtitle. The shared widget supplies the current mode names.
- The login-proxy option is enabled in `features/extensions/src/adapters/plugins/agent-packages.ts`. The binding in `features/extensions/src/adapters/mcp.ts` chooses that proxy for matching plugin declarations. `features/extensions/src/adapters/plugins/oauth-proxy.ts` obtains the signed-in credential for the declared endpoint and uses the manifest's local proxy for listing and calling tools.
- External MCP removal already takes effect as soon as the command completes. [The removal command](../features/extensions/src/tools/integrations.ts#L56) disconnects the server after moving it to Trash. [The disconnection adapter](../features/extensions/src/adapters/external-mcp.ts#L162) immediately removes the live connection and invalidates a pending check. The app uses its own command transport, so there is no Jini delete-route response or restart flag for this host to migrate.
- `features/chat/src/adapters/chat-run-projection.ts` and `apps/desktop/src/main/chat-ipc.ts` use plain notices for expiry and native-tool approval, including validated tool names. The launch path matters because the daemon can throw its structured refusal before the app attaches the stream. Ordinary provider launch failures use a fixed fallback sentence.
- The installed release omitted changelogs for office and plugin-catalog. Connectors, memory, node-adapters, oauth, plugins and registry shipped changelogs without a 0.7.47 heading. The installed exports and relevant runtime code were checked as well.
- The requested base had build and guard failures in the calendar control publication, two delete-card fixture types, a permission-row hook and the placement of the Settings redirect test. The host now publishes the existing calendar controls, the test types are explicit, the hook is injectable and the redirect test runs from the desktop renderer test directory with the same assertions.

## Shared adapters

- `features/admin/src/adapters/canvas-history.ts` infers the return type now that `CommandHistoryStep` only references public types.
- `features/chat/src/react/ChatPanel.tsx`, `ChatQueue.tsx` and `chat-transport.ts` use the composer origin from Jini and pass it along with held queue entries. The draft rewrite preserves origin through redaction. App-generated retries and unmarked sends are treated as programmatic. Jini keeps the programmatic mark if a draft is edited down to spaces. Completely clearing the draft resets the mark.
- `apps/desktop/src/main/commands/catalog.ts` delegates snapshot refresh to Jini. The existing composite revision in `commands/mcp.ts` includes command registration, plugins and vocabulary.
- `apps/desktop/src/renderer/diagnostics/boundaries.tsx` uses the Jini reset key alongside a host fallback that retains crash references and the second-attempt renderer reload.
- `packages/storage/transaction.mjs` delegates to the shared synchronous helper and keeps its public signature. No production caller used the nested throw for control flow. The MCP Trash test now explicitly asserts its after-commit requirement. Four direct tests cover commit, rollback, nested success and failure isolation, and a rollback failure preserving both errors.

## Agent behavior

- The merged branch already supplied storage and the assistant's `settings.set` path in [the settings commands](../apps/desktop/src/main/app-data-ipc.ts#L32), along with [person-initiated dock dismissal](../apps/desktop/src/renderer/hooks/use-dock-requests.ts#L7). The migration reused those paths, removed the multiple-agent preference and wired the Jini dialog in `features/chat/src/react/ChatBehaviorSettings.tsx`.
- The setting defaults off. With it enabled, person-initiated dock dismissal calls the pane's Stop action. Closing the desktop window drains active app chats before it closes. The assistant closing its own dock leaves the current answer running. Non-app callers keep their own sessions.
- The tool parity entry, deterministic settings behavior case and playbook use the same `stopOnExit` property. The dialog passes neither an always-on port nor a history-compaction port.
- Existing policy sets subagents off where supported. One supported CLI has no per-run subagent control. Forcing the flag there would make Jini refuse the launch, changing the default. Jini support for enforcing that flag on this CLI remains a gap.

## Regression proof

- The desktop word processor saves styled HTML and opens a new editor instance with the same font, size and color in `apps/desktop/src/renderer/document-images.test.ts`.
- `features/chat/src/adapters/chat-session.test.ts` verifies both message lines are outside closed disclosures and use preserved whitespace in the actual generated approval card.
- The [existing printed-checkbox case](../features/documents/src/tools/pdf/signing-autofill.test.ts#L842) already verifies the checkbox geometry and fill action. The [suggestion limit case](../features/documents/src/tools/pdf/signing-autofill.test.ts#L915) uses 101 flat pages to prove the app caps the result at 200 signing suggestions.
- `features/chat/src/adapters/engine-failure.test.ts` verifies both limit phrases reach the existing alternate-engine path with a plain message.

The tests cover synthetic inputs. A headless browser check at 390 pixels verified keyboard opening, both toggle values, Escape and focus restoration. The native OS window-close event, cancellation of a running CLI process and OAuth against a real provider still need a real desktop session. The install reports an Electron peer range mismatch for the Jini office package. No Electron dependency was changed.

## Redaction benchmark

Five timed calls per version and input size, same Linux x64 cloud machine with Node v24.22.3. Both versions ran in one process. Inputs were exact-size ASCII prefixes of synthetic JSON from `JSON.stringify({ password: 'fake"value"'.repeat(bytes) }).slice(0, bytes)`. Three 1 KiB calls warmed each version. The timer measured only `redactSecrets` and the output matched at each size.

| Input | 0.7.46 median | 0.7.47 median |
| ---: | ---: | ---: |
| 4 KiB | 5.356 ms | 0.778 ms |
| 16 KiB | 74.085 ms | 0.842 ms |
| 32 KiB | 319.365 ms | 4.579 ms |
| 64 KiB | 1,189.690 ms | 3.270 ms |

## Verification commands

The shell used the repository-pinned pnpm 10.33.2. When Corepack could not resolve the registry, the published pnpm tarball supplied the same version. The final install, workspace build, desktop build, CI typecheck, route parity, playbook guard, and changed-file checks completed successfully. Parity classified 825 routes, IPC actions and dialogs with zero errors. The renderer build reported large chunks and ineffective dynamic imports.

```sh
pnpm --version
NO_PROXY= no_proxy= pnpm install --no-frozen-lockfile
pnpm exec tsc -b features/admin/tsconfig.build.json
pnpm run build:workspaces
pnpm run typecheck
pnpm run build
pnpm --filter difm-desktop run build:renderer
pnpm --filter difm-desktop run build:web
pnpm run parity
pnpm run playbook:check
pnpm run check:quick
git diff --check origin/batch/codex-1222h
```

Focused Node tests passed for the base regressions (27), composer origin (7), catalog refresh (2), transaction and Trash (5), stop-on-exit and Settings (31), migration regressions (8), and the desktop chat IPC file (17). The eight regression cases overlap with the other groups. These commands use Bash brace expansion for repeated paths.

```bash
node --conditions=@difm/source --import tsx --test \
  apps/desktop/src/renderer/hooks/settings-route.test.ts apps/desktop/src/main/delete-cards.test.ts

node --import tsx --test apps/desktop/src/main/commands/catalog.test.ts

export TSX_TSCONFIG_PATH=development/coverage/tsconfig.json
test_args=(--conditions=@difm/source --import tsx --import ./apps/desktop/scripts/register-test-renderer.mjs --test)

node "${test_args[@]}" apps/desktop/src/renderer/chat-transport.test.ts
node "${test_args[@]}" packages/storage/transaction.test.mjs apps/desktop/src/main/external-mcp-trash.test.ts
node "${test_args[@]}" features/chat/src/{testing/ChatBehaviorSettings.test.tsx,adapters/chat-session.test.ts} \
  apps/desktop/src/{renderer/hooks/use-dock-requests.test.tsx,main/app-data-ipc.test.ts,main/commands/assistant-caller.test.ts,main/composition/diagnostics/incidents.test.ts}
node "${test_args[@]}" --test-name-pattern='approval card shows both|usage limits reach|expired delete|same safe reason|approval-required launch|same font, size|at most 200|printed checkboxes' \
  features/chat/src/adapters/{chat-session,engine-failure,chat-run-projection}.test.ts \
  apps/desktop/src/{main/chat-ipc.test.ts,renderer/document-images.test.ts} \
  features/documents/src/tools/pdf/signing-autofill.test.ts
node "${test_args[@]}" apps/desktop/src/main/chat-ipc.test.ts
```

The benchmark ran as `node "$scratch/redaction-benchmark.mjs"`. It loaded both published implementations from the pnpm virtual store, sampled each release once per round with `performance.now()`, asserted equal output and took the third value in each sorted group of five.

The selected tool-coverage case passed with the built web host, throwaway data and the deterministic fixture engine. It checked that the assistant can enable and disable the setting and that unrelated settings actions preserve it.

```sh
TMPDIR="$scratch" node --test --test-name-pattern='Reorder and reset the sidebar' development/tool-coverage/behavior-g.test.mjs
```
