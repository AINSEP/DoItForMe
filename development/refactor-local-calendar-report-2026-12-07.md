# DIFM Calendar — local-only scope, December 7, 2026

The final owner direction limits this slice to the removable DIFM Calendar. The local event store, migration, side-panel editor and typed registry commands live in `plugins/agent/difm-calendar`. Calendar shows local events beside tasks and schedules. Creating or editing an event does not require external access. Deleted events go to Trash, and undo and restore remain available. Chat confirms the local save without prompting to connect Google.

The prototype sign-in, sync worker, Google release config, controls and commands were removed. `GoogleAuthPort` and `CalendarSyncProvider` are interface-only seams in `@difm/contracts`. No provider is implemented or wired to DIFM Calendar. The original Calendar migration was left intact and a second ledger step removes its unused sync metadata without changing event or Trash records. It does not access the legacy Google plugin's credentials.

The separate legacy Google Calendar plugin retains its original manifest, MCP servers, OAuth behavior, tools and grants. Its restored error paths now classify invalid input or malformed replies to keep the existing ratchet from growing. Its skill offers AINSEP through the user's signed-in Chrome only for an explicit Google Calendar request when the existing plugin cannot act, and only after the user opts in. The MCP discovery fix remains. `list_external_mcp_tools` was a retired standalone name, while the command alias still worked inside the dispatcher. Bundled guidance now uses `get` with `{"command":"integration.listTools","input":{}}`, then `invoke` with `integration.call` when needed.

The optional bundle uses the existing agent-plugin pipeline rather than a required workspace feature under `features/`. Removing the plugin source removes the Calendar page and nav entry without affecting Dashboard, tasks, schedules, or the separate Google plugin. No Jini or frozen canvas source was edited. DIFM Calendar uses neither keychain nor safeStorage.

## Owner Mac hand-check

Use a disposable profile. Add a timed event and an all-day event from Calendar, then edit notes and location, move an event to Trash, restore it, and reload. From Dashboard, ask “Add dentist to my calendar tomorrow at 3pm.” Expect a local save with no Google prompt. Then ask “Move it to 4pm and set the location to North office,” “Remove the dentist appointment,” and “Restore the dentist appointment from Trash.” Ask “List External MCP Tools” to check the corrected discovery path. For the optional fallback, ask “I specifically need this on Google Calendar. What are my options?” Decline Chrome and verify it never opens.

## Verification

- Both `DIFM_GUARD_BASE=bc7baabc pnpm run gates` and `DIFM_GUARD_BASE=bc7baabc pnpm run guards:fixtures` passed with the DIFM Calendar plugin installed and with its source folder physically removed from a detached worktree. The removal build omitted the DIFM Calendar entry and renderer chunk and still emitted the legacy Google MCP server. Parity classified 694 routes and IPC actions without errors.
- Electron Builder staged Electron 43.8.13 Linux x64. The staged executable in Node mode loaded the local plugin, applied its migration and saved a local event. Its ASAR contained the Calendar renderer assets. Its resources contained the legacy Google manifests and server but no prototype OAuth config or sync adapter.
- `DIFM_GUARD_BASE=bc7baabc pnpm run guards:prepare` passed with no baseline changes. Relative to the preceding branch head, general findings stayed at 595, R1d at 329 and unledgered schema entries at 114.
- A disposable SQLite upgrade from the previous packaged plugin preserved a live event and a trashed event. The upgraded plugin restored the trashed event and saved a new local event. No Calendar connect command was registered.
- The restored legacy Google proxy answered a local `tools/list` request. Its plugin manifest, MCP manifest and server entry matched the pre-slice versions byte-for-byte. No real Google sign-in or API calls were made.

The local save, clarification, edit, Trash and restore scenarios and the MCP discovery scenario were written, not run. No tests, evals or journeys were run.
