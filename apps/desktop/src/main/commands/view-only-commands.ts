/**
 * Commands that only change what is on the screen, so the activity list records them as reads.
 * Their risk, approval and policy are unchanged. A command that stores or changes anything does not belong here:
 * `files.open` keeps a file tab, `doc.open` and `sheet.open` stamp the last-opened time, `notification.open`
 * marks a notification read, and closing the assistant can stop its running answer.
 */
export const viewOnlyCommands: ReadonlySet<string> = new Set([
  'actionItems.inspect', 'assistant.open', 'calendar.navigate', 'calendar.open', 'calendar.select', 'calendar.tab',
  'chat.openPendingApproval', 'dashboard.open', 'dashboard.openSigning', 'files.back', 'files.open_download_folder',
  'navigation.back', 'navigation.forward', 'navigation.open', 'navigation.reload', 'navigation.selectSection',
  'notification.openSettings', 'notification.setOpen', 'pdf.open', 'pdf.start_signing', 'phone.open', 'recording.open',
  'schedule.openRun', 'tab.scroll', 'task.open', 'ui.open_keys',
]);
