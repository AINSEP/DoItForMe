import { revisionBinding, CommandRefusal } from '@difm/commands';
import { defineCommand, jsonOutput } from '@difm/commands';
import { notificationRequest, testNotificationInput, type ChatRunCaller, redactSecrets, type DesktopNotification } from '@difm/contracts';
import { z } from 'zod';
import type { createDesktopNotifications } from '../adapters/notifications.ts';

const command = defineCommand<ChatRunCaller>();
const emptyInput = z.strictObject({});
const channel = 'desktop';

type Notifications = ReturnType<typeof createDesktopNotifications>;

type AssistantView = <T extends Pick<DesktopNotification, 'body' | 'target'>>(event: T) => T;

export function bindNotificationCommands(notifications: Notifications, assistantView: AssistantView) {
  return [...notificationViewCommands(notifications, assistantView), ...notificationDeliveryCommands(notifications)];
}

function notificationViewCommands(notifications: Notifications, assistantView: AssistantView) {
  const { service, navigation, wake, changed } = notifications;
  const [, preferences, save, , retry] = notificationRequest.options;
  return [
    command({ output: jsonOutput, id: 'notification.inbox',
      description: 'Read the desktop notification inbox (up to 30 recent items) and unread count.\nUse when: Checking recent alerts, unread desktop notifications, or finding a notification id before calling notification.open, notification.read, or notification.retry.\nDon\'t use when: Reading notification trigger settings or quiet hours — use notification.preferences instead; reading the urgent dashboard summary — use dashboard.get instead.\nArguments: None (empty object {}).\nReturns: Object with entries (array of desktop notification records with id, title, body, target, severity, read/delivery state) and unread count (plus open navigation request for user callers).\nSide effects: None (read-only).\nFails when: Throws CommandRefusal with code INPUT on unexpected fields, or UNAVAILABLE if disabled.\nKeywords: notification inbox, alerts, unread notifications, bell list. Examples: "Show me my recent notifications"; "Do I have any unread alerts?".',
      input: emptyInput, risk: 'read',
    apply: (_, caller) => {
      const inbox = service.inbox({ channel, limit: 30 });
      return caller.actor === 'user' ? { ...inbox, open: navigation.current() } : { ...inbox, entries: inbox.entries.map((entry) => ({ ...entry, event: assistantView(entry.event) })) };
    },
  }),
    command({ output: jsonOutput, id: 'notification.setOpen',
      description: 'Open or close the desktop notification bell popover.\nUse when: The user asks to show, open, hide, or dismiss the notification bell popover.\nDon\'t use when: Reading the contents of the inbox — use notification.inbox instead; opening a specific notification target — use notification.open instead.\nArguments: open (required boolean; true opens the bell popover, false dismisses it).\nReturns: Nothing (void).\nSide effects: Sets the pending notification popover open/dismiss navigation request and notifies UI listeners. Does not mark notifications read.\nFails when: Throws CommandRefusal with code INPUT if open is missing or non-boolean, BUSY while undoing, or UNAVAILABLE if disabled.\nKeywords: notification bell, open notifications, close notifications popover, hide alerts. Examples: "Open the notification bell"; "Close the notifications panel".',
    input: z.strictObject({ open: z.boolean() }), risk: 'local-reversible', apply: ({ open }) => navigation.setOpen(open) }),
    command({ output: jsonOutput, id: 'notification.open',
      description: 'Open the post, task, or schedule run linked to a desktop notification.\nUse when: Navigating to the item behind a notification after getting its id from notification.inbox or dashboard.get.\nDon\'t use when: Only opening the notification bell popover — use notification.setOpen instead; only marking a notification read without navigating — use notification.read instead.\nArguments: id (required string, 1-100 chars; from notification.inbox or dashboard.get) and optional postIndex (integer 0-1999; zero-based index into watchPosts to open a specific post link).\nReturns: Nothing (void).\nSide effects: Focuses the window or opens the watch post link, sets the navigation target, and marks non-inbox notifications read.\nFails when: Throws CommandRefusal with code INPUT if the notification id is not found or invalid, Error if postIndex has no valid link, BUSY while undoing, or UNAVAILABLE if disabled.\nKeywords: open notification, jump to alert, open watch post, view notification target. Examples: "Open that notification from the bell"; "Take me to the second post in that watch alert".',
    input: retry.omit({ action: true }).extend({ postIndex: z.number().int().min(0).max(1999).optional() }), risk: 'local-reversible', apply: ({ id, postIndex }) => {
      const entry = service.find({ channel, id });
      if (!entry) throw new CommandRefusal('INPUT', 'Notification not found.');
      navigation.openTarget(entry, postIndex);
      const { target } = entry;
      if (target.kind !== 'inbox' && service.markRead({ channel, id })) changed();
    } }),
    command({ output: jsonOutput, id: 'notification.preferences',
      description: 'Read desktop notification trigger toggles and local quiet hours.\nUse when: Checking which event types trigger desktop alerts or whether quiet hours are configured before editing them.\nDon\'t use when: Changing triggers or quiet hours — use notification.save instead; checking OS permission status — use notification.permission instead.\nArguments: None (empty object {}).\nReturns: Object with triggers (booleans for task-waiting, task-done, task-failed, schedule-finished, approval-expiring) and quietHours ({ start, end } in HH:MM or null).\nSide effects: None (read-only).\nFails when: Throws CommandRefusal with code INPUT on unexpected fields, or UNAVAILABLE if disabled.\nKeywords: notification preferences, alert settings, quiet hours, notification triggers. Examples: "What are my current notification settings?"; "Are quiet hours turned on?".',
    input: preferences.omit({ action: true }), risk: 'read', background: true, apply: service.preferences }),
    command({ output: jsonOutput, id: 'notification.save',
      description: 'Update desktop notification triggers or local quiet hours while preserving omitted preferences.\nUse when: Turning specific notification triggers on or off, setting a quiet hours window, or clearing quiet hours (null).\nDon\'t use when: Only reading current preferences — use notification.preferences instead; opening OS-level notification settings — use notification.openSettings instead.\nArguments: preferences (required object) containing optional triggers (partial booleans for task-waiting, task-done, task-failed, schedule-finished, approval-expiring) and optional quietHours ({ start: "HH:MM", end: "HH:MM" } with start !== end, or null to disable).\nReturns: Nothing (void).\nSide effects: Persists merged notification preferences, notifies listeners, and wakes the notification pump. Does not change OS notification permissions.\nFails when: Throws CommandRefusal with code INPUT on invalid HH:MM format, identical start and end times, or unknown keys; BUSY while undoing; UNAVAILABLE if disabled.\nKeywords: change notification settings, mute alerts, set quiet hours, toggle triggers. Examples: "Mute notifications from 10pm to 7am"; "Stop notifying me when tasks finish".',
    input: save.omit({ action: true }), risk: 'local-reversible', background: true, apply: ({ preferences }) => {
      const previous = service.preferences();
      service.savePreferences({ preferences: {
        triggers: { ...previous.triggers, ...preferences.triggers },
        quietHours: preferences.quietHours === undefined ? previous.quietHours : preferences.quietHours,
      } });
      changed();
      wake();
    } }),
  ];
}

function notificationDeliveryCommands(notifications: Notifications) {
  const { service, navigation, wake, changed } = notifications;
  const [, , , read, retry, acknowledge] = notificationRequest.options;
  const retryCard = (id: string) => {
    const entry = service.find({ channel, id });
    if (!entry) throw new CommandRefusal('INPUT', 'Notification not found.');
    return { title: 'Retry delivery', confirmLabel: 'Retry delivery', detail: redactSecrets({ input: entry.title }), rows: [
      { label: 'Delivers to', value: 'Desktop notification' },
      { label: 'Message', value: redactSecrets({ input: entry.body }) },
    ] };
  };
  return [
    command({ output: jsonOutput, id: 'notification.read',
      description: 'Mark one desktop notification read, or mark all desktop notifications read when id is omitted.\nUse when: Clearing the unread badge for a single notification or marking the entire notification inbox read.\nDon\'t use when: Opening the notification target in the app — use notification.open instead.\nArguments: Optional id (string, 1-100 chars; from notification.inbox). Omit id to mark every desktop notification read.\nReturns: Nothing (void).\nSide effects: Marks the matching notification(s) as read and notifies listeners if any state changed. Does not delete notifications.\nFails when: Throws CommandRefusal with code INPUT on invalid id format, BUSY while undoing, or UNAVAILABLE if disabled.\nKeywords: mark read, clear unread notifications, dismiss badge, mark all read. Examples: "Mark all my notifications as read"; "Clear that unread alert".',
      input: read.omit({ action: true }),
    risk: 'local-reversible', apply: ({ id }) => { if (service.markRead({ channel, id })) changed(); } }),
    command({ output: jsonOutput, id: 'notification.retry',
      description: 'Retry delivery of a failed desktop notification.\nUse when: Re-attempting delivery for a notification whose previous delivery failed.\nDon\'t use when: Sending a new sample alert — use notification.test instead; opening an existing notification — use notification.open instead.\nArguments: id (required string, 1-100 chars; obtain from notification.inbox).\nReturns: Nothing (void).\nSide effects: Requeues the notification for delivery, notifies listeners, and wakes the notification pump. Requires user approval when invoked by the agent (external risk).\nFails when: Throws CommandRefusal with code INPUT on invalid id, CHANGED if the notification changed during approval, CommandApprovalError if declined or cancelled, BUSY while undoing, or UNAVAILABLE if disabled.\nKeywords: retry notification, resend alert, failed delivery, redeliver notification. Examples: "Retry that failed notification"; "Try delivering that alert again".',
    approvalCopy: { title: 'Retry delivery', summary: 'Review the details before allowing this action.', actionVerb: 'Retry delivery' }, input: retry.omit({ action: true }),
    risk: 'external', approvalBinding: revisionBinding('1', 'notification.retry', retry.omit({ action: true }), ({ id }) => JSON.stringify(service.find({ channel, id }) ?? null)),
    approval: ({ id }) => retryCard(id), apply: ({ id }) => { if (service.retry({ channel, id })) { changed(); wake(); } } }),
    command({ output: jsonOutput, id: 'notification.acknowledge',
      description: 'Acknowledge a pending desktop notification navigation request from the renderer UI.\nUse when: Called by the desktop UI to clear a handled notification navigation token.\nDon\'t use when: Acting as the chat assistant — this command is UI-only; use notification.open or notification.setOpen instead.\nArguments: action ("acknowledge") and token (required UUID from notification.inbox open state).\nReturns: Nothing (void).\nSide effects: Clears the pending notification navigation token if it matches. Does not change read state.\nFails when: Throws CommandRefusal with code HUMAN_REQUIRED if called by the agent, INPUT on invalid token, BUSY while undoing, or UNAVAILABLE if disabled.\nKeywords: acknowledge notification navigation, clear navigation token, ui notification ack. Examples: "Acknowledge handled notification navigation"; "Clear the active notification redirect token".',
    input: acknowledge, risk: 'local-reversible', uiOnly: true, apply: navigation.acknowledge }),
    command({ output: jsonOutput, id: 'notification.permission',
      description: 'Read desktop notification host support and permission status.\nUse when: Checking whether the current host (electron or browser) supports desktop notifications and whether OS settings can be opened.\nDon\'t use when: Opening the OS notification settings pane — use notification.openSettings instead; checking in-app trigger settings — use notification.preferences instead.\nArguments: None (empty object {}).\nReturns: Object with host ("electron" or "browser"), supported (boolean), permission ("unknown", "granted", "denied", or "default"), and settingsAvailable (boolean).\nSide effects: None (read-only).\nFails when: Throws CommandRefusal with code INPUT on unexpected fields, or UNAVAILABLE if disabled.\nKeywords: notification permission, notifications allowed, alert support, os permission. Examples: "Are desktop notifications enabled on my computer?"; "Check if notifications are supported here".',
    input: emptyInput, risk: 'read', apply: notifications.permission }),
    command({ output: jsonOutput, id: 'notification.openSettings',
      description: 'Open operating system notification settings on macOS or Windows so the user can grant notification permission.\nUse when: Guiding the user to enable Allow Notifications for Do It For Me in OS settings.\nDon\'t use when: Only checking permission support — use notification.permission instead; changing in-app triggers or quiet hours — use notification.save instead.\nArguments: None (empty object {}).\nReturns: Object with opened (boolean; true if the host provides an OS settings opener, false otherwise such as browser mode).\nSide effects: Launches the OS notification settings panel when supported. Does not grant OS permission directly (only the user can).\nFails when: Throws CommandRefusal with code INPUT on unexpected fields, BUSY while undoing, or UNAVAILABLE if disabled.\nKeywords: open notification settings, allow notifications, system alert settings, macos notifications. Examples: "Open my system notification settings"; "Help me turn on OS notifications for this app".',
    input: emptyInput, risk: 'local-reversible', apply: notifications.openSettings }),
    command({ output: jsonOutput, id: 'notification.test',
      description: 'Send a test notification to the Do It For Me notification bell immediately.\nUse when: Verifying or demoing desktop notifications without creating a task or schedule.\nDon\'t use when: Retrying a failed real notification — use notification.retry instead; sending an external phone/chat message — use messaging.send instead.\nArguments: Optional title (trimmed string, 1-120 chars; defaults to "Test notification") and optional body (trimmed string, 1-2000 chars; defaults to "This is what a notification looks like.").\nReturns: Object with id (string starting with "test:").\nSide effects: Enqueues a low-severity inbox notification with secrets redacted, notifies listeners, and wakes the notification pump.\nFails when: Throws CommandRefusal with code INPUT if title or body is empty or exceeds length limits, BUSY while undoing, or UNAVAILABLE if disabled.\nKeywords: test notification, demo alert, try notification bell, sample alert. Examples: "Send me a test notification"; "Try popping up a sample alert to see if it works".',
    input: testNotificationInput, risk: 'local-reversible', apply: notifications.test }),
  ];
}
