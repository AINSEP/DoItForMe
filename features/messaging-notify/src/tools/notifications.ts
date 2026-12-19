import { revisionBinding, CommandRefusal } from '@difm/commands';
import { defineCommand, jsonOutput } from '@difm/commands';
import { notificationRequest, testNotificationInput, type ChatRunCaller } from '@difm/contracts';
import { z } from 'zod';
import type { createDesktopNotifications } from '../adapters/notifications.ts';

const command = defineCommand<ChatRunCaller>();
const emptyInput = z.strictObject({});
const channel = 'desktop';

export function bindNotificationCommands(notifications: ReturnType<typeof createDesktopNotifications>) {
  const { service, navigation, wake, changed } = notifications;
  const [, preferences, save, read, retry, acknowledge] = notificationRequest.options;
  return [
    command({ output: jsonOutput, id: 'notification.inbox', description: 'Read the desktop notification inbox.', input: emptyInput, risk: 'read',
    apply: (_, caller) => ({ ...service.inbox({ channel, limit: 30 }), ...(caller.actor === 'user' && { open: navigation.current() }) }),
  }),
    command({ output: jsonOutput, id: 'notification.setOpen', description: 'Open or close the notification bell popover.',
    input: z.strictObject({ open: z.boolean() }), risk: 'local-reversible', apply: ({ open }) => navigation.setOpen(open) }),
    command({ output: jsonOutput, id: 'notification.open', description: 'Open the post, task, or schedule run linked to a notification by ID from dashboard.get or notification.inbox. For a particular watch post, supply its zero-based postIndex in watchPosts.',
    input: retry.omit({ action: true }).extend({ postIndex: z.number().int().min(0).max(1999).optional() }), risk: 'local-reversible', apply: ({ id, postIndex }) => {
      const entry = service.find({ channel, id });
      if (!entry) throw new CommandRefusal('INPUT', 'Notification not found.');
      navigation.openTarget(entry, postIndex);
      const { target } = entry;
      if (target.kind !== 'inbox' && service.markRead({ channel, id })) changed();
    } }),
    command({ output: jsonOutput, id: 'notification.preferences', description: 'Read notification preferences and quiet hours.',
    input: preferences.omit({ action: true }), risk: 'read', background: true, apply: service.preferences }),
    command({ output: jsonOutput, id: 'notification.save', description: 'Change desktop notification triggers or local quiet hours. Omitted preferences are preserved.',
    input: save.omit({ action: true }), risk: 'local-reversible', background: true, apply: ({ preferences }) => {
      const previous = service.preferences();
      service.savePreferences({ preferences: {
        triggers: { ...previous.triggers, ...preferences.triggers },
        quietHours: preferences.quietHours === undefined ? previous.quietHours : preferences.quietHours,
      } });
      changed();
      wake();
    } }),
    command({ output: jsonOutput, id: 'notification.read', description: 'Mark a desktop notification read, or all when ID is omitted.', input: read.omit({ action: true }),
    risk: 'local-reversible', apply: ({ id }) => { if (service.markRead({ channel, id })) changed(); } }),
    command({ output: jsonOutput, id: 'notification.retry', description: 'Retry a failed desktop notification delivery.',
    approvalCopy: { title: 'Retry delivery', summary: 'Review the details before allowing this action.', actionVerb: 'Retry delivery' }, input: retry.omit({ action: true }),
    risk: 'external', approvalBinding: revisionBinding('1', 'notification.retry', retry.omit({ action: true }), ({ id }) => JSON.stringify(service.find({ channel, id }) ?? null)), apply: ({ id }) => { if (service.retry({ channel, id })) { changed(); wake(); } } }),
    command({ output: jsonOutput, id: 'notification.acknowledge', description: 'Acknowledge a desktop notification navigation request.',
    input: acknowledge, risk: 'local-reversible', uiOnly: true, apply: navigation.acknowledge }),
    command({ output: jsonOutput, id: 'notification.permission', description: 'Read desktop notification support and permission when available. Electron can report support. Unknown permission means the operating system settings must be checked.',
    input: emptyInput, risk: 'read', apply: notifications.permission }),
    command({ output: jsonOutput, id: 'notification.openSettings', description: 'Open system notification settings on macOS or Windows. Ask the user to enable Allow Notifications for Do It For Me; only they can grant OS permission. In browser mode use Settings → Notifications to enable browser alerts.',
    input: emptyInput, risk: 'local-reversible', apply: notifications.openSettings }),
    command({ output: jsonOutput, id: 'notification.test', description: 'Send a test notification to the DIFM bell immediately. Optionally supply a title and message body. Use this to demo notifications without creating a schedule.',
    input: testNotificationInput, risk: 'local-reversible', apply: notifications.test }),
  ];
}
