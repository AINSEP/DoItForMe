# Group g tool coverage — 2026-12-08

- Branch `codex/rf-cov-g`, starting commit `1819cb6b`, guard base `910aa887`.
- Implementation `c3710d08`.
- Group g exceptions **86 → 0**. Added live behavior evidence for 82 tools and removed four dead MCP advertisements.
- Repository-wide exceptions **409 → 323**. Deleted only Group g entries from the allowlist. The comma on the surviving final entry was removed to keep the file valid JSON.

## Covered tools

- Calendar — `calendar.context`, `calendar.moveTask`, `calendar.navigate`, `calendar.open`, `calendar.range`, `calendar.refresh`, `calendar.select`, `calendar.tab`.
- Dashboard and navigation — `dashboard.open`, `dashboard.openSigning`, `get_active_context`, `get_page_context`, `navigation.back`, `navigation.forward`, `navigation.list`, `navigation.selectSection`, `ui.open_keys`.
- Diagnostics and activity — `activity.list`, `diagnostics.errors.get`, `diagnostics.errors.list`, `diagnostics.errors.sendTest`, `diagnostics.memory.get`, `diagnostics.page.reload`, `tool_gaps_list`, `undo`, `undo.target`.
- Notes — `note.append`, `note.backlinks`, `note.create`, `note.get`, `note.links`, `note.list`, `note.remove`, `note.rename`, `note.search`, `note.update`.
- Notifications — `notification.inbox`, `notification.open`, `notification.openSettings`, `notification.permission`, `notification.preferences`, `notification.read`, `notification.retry`, `notification.save`, `notification.setOpen`, `notification.test`.
- Settings and sidebar — `settings.get`, `settings.set`, `sidebar.list`, `sidebar.move`, `sidebar.reset`.
- Stickies — `stickies.create`, `stickies.delete`, `stickies.list`, `stickies.move`, `stickies.pin`, `stickies.to_todo`, `stickies.unpin`, `stickies.update`.
- Workspace and engines — `agent.geminiToolsStatus`, `agent.setupGeminiTools`, `workspace.backup.createLocal`, `workspace.backup.list`, `workspace.backup.schedule`, `workspace.setup.engines`.
- Integrations and feeds — `feed.read`, `integration.call`, `integration.check`, `integration.grant`, `integration.list`, `integration.listTools`, `integration.remove`.
- MCP discovery, execution and output — `assistant_render_ui`, `describe_command`, `describe_tool`, `execute_delegated_tool`, `execute_readonly_delegated_tool`, `find`, `read_tool_result`, `search_commands`, `search_tools`, `wait_for`.

## Bugs fixed

- `workspace.backup.schedule` took a bare string, which the live `invoke` schema rejected before dispatch. The registry now accepts `{ interval }`, while the existing renderer bridge still accepts the scalar. The check proves both paths and reads the saved schedule and real backup bytes. `features/admin/src/tools/backups.ts:25`, `apps/desktop/src/main/composition/slices/admin.ts:56`.
- `stickies.pin` reported a browser-mode limitation as an incident. It now returns the typed unavailable refusal. The check verifies the exact sticky is unchanged and that a previously saved desktop pin can still be cleared. `features/notes-office/src/core/stickies.ts:97`.
- `feed.read` turned an unreachable or unsupported feed into an opaque incident. Expected feed exhaustion now returns a typed unavailable result with recovery guidance. The isolated check proves a private source is never contacted. `features/tasks/src/adapters/schedule/feed-source.ts:15`, `features/tasks/src/tools/watch.ts:51`.

## Removed tools

- `start_run`, `get_run`, `cancel_run`, and `list_agents` were MCP-native advertisements, not DIFM registry commands or parity entries. All four returned HTTP 404 because the app's scoped assistant bridge does not mount the generic daemon routes. DIFM now opts out in the stdio and HTTP rosters. The fixture checks all four are absent while `get_active_context` still returns live workspace data. `features/chat/src/adapters/chat-host.ts:119`, `features/chat/src/adapters/chat-mcp-transport.ts:11`. No Jini package was changed.

## Remaining exceptions

None in Group g. Native Electron pin creation, OS notification settings, Gemini setup, external feed access, credential entry and PDF signing were exercised only to their supported fixture or human boundary. The integration check used a synthetic loopback MCP server and the real app approval and grant workflow.

## Verification

Baseline at `1819cb6b` with `DIFM_GUARD_BASE=910aa887 pnpm run tool-coverage`:

```text
Catalog 577 (427 executable) | covered 18 | unavailable 150 | grandfathered 409 | failures 0
```

At `c3710d08` in a fresh worktree with `DIFM_GUARD_BASE=910aa887 pnpm run tool-coverage`:

```text
Catalog 573 (423 executable) | covered 100 | unavailable 150 | grandfathered 323 | failures 0
```

The runner discovered the Group g file alongside the original behavior and gate tests. All 24 Group g checks, five original behavior checks and four gate checks passed. The pre-existing shared-browser demo claim remains unavailable in the isolated fixture.

- `DIFM_GUARD_BASE=910aa887 pnpm run gates` passed. Error and storage guard counts did not increase.
- `pnpm run guards:fixtures` passed.

No evals, journeys, demo cases or headed runs were executed.
