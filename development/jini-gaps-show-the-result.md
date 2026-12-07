# Jini gaps for result-page navigation

This checkout pins Jini packages to 0.7.6. No Jini packages were changed.

- Jini's DOM driver operates on a renderer document. It doesn't provide an Electron main-to-renderer transport or a native window driver. DIFM passes the existing chat-window exchange to Jini's driver instead of implementing a second driver. Native dialogs and arbitrary Electron windows are not exposed.
- Jini resolves a published entity to a route, but the host must supply the record lookup and its selection or deep-link semantics. DIFM uses the existing routes for task, Calendar, Office, slide, saved-view and Viewer records. The existing PDF and signing commands remain the permission-checked way to open those results. Features without an item deep link can only open the relevant page or tab.
- The shared element snapshot does not carry DIFM's record IDs, revisions, filters, or previous workspace. The existing app-context snapshot supplies these domain fields alongside the Jini observation. Opaque save and approval effects still go through their typed domain commands. There is no generic agent-accessible submit or approval control.
- The packaged engine definitions describe bridge delivery, not the native schema inventory advertised by each installed CLI and model. The turn-one gate counts all MCP schemas configured by DIFM, including Jini's bridge helpers. In particular, agy does not expose the same per-run native-tool restrictions as Claude Code and Codex.
