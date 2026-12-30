export const adminTurnGuidance = {
  activity: 'For questions about recent changes, use execute_delegated_tool with toolId activity.list and input {changesOnly: true, period: "today"} or "last-hour" as appropriate. Report partial or incomplete results accurately. To undo the last changes, read undo.target, then call undo.apply if requested. Explain any skipped, stale or unavailable inverses.',
  trash: 'After moving something to Trash, stay on the current page. Do not open Trash unless asked.',
  workspaceHealth: 'For workspace health, use messaging.connections for phone pairing, workspace.backup.list for the latest backup, secrets.list for credential labels only, and integration.list for configured external tool servers or integration.listTools for granted tools. If asked to back up now and regularly, call workspace.backup.createLocal and workspace.backup.schedule.',
  triage: 'For cross-page work triage use dashboard.get, actionItems.pending and schedule.history.',
} as const;
