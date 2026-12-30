import type { DatabaseSync } from 'node:sqlite';
import type { ApprovalTarget } from '../core/messaging/ports.js';
import type { createMessaging } from '../core/messaging/service.js';
import { reviewReference } from '@difm/contracts';
import { triggerLabels, type DesktopNotification } from '@difm/contracts';
import type { SupplementalNotificationChannel } from './notification-channel-registration.ts';

type Messaging = ReturnType<typeof createMessaging>;
type Ports = { db: DatabaseSync; messaging: Messaging; now: () => number; channel: string; legacyEvents?: boolean; enabled: () => boolean };
type Approval = ApprovalTarget & { taskId: string };

function bindApprovalPrompts({ db, messaging, now, channel, enabled }: Ports): SupplementalNotificationChannel['collect'] {
  let list: ReturnType<DatabaseSync['prepare']> | undefined;
  return ({ enqueue }) => {
    const pairing = enabled() ? messaging.pairing() : undefined;
    if (!pairing) return;
    list ??= db.prepare(`SELECT a.id, a.expires_at AS expiresAt, a.task_id AS taskId FROM task_approvals a
      WHERE a.state = 'pending' AND a.action = 'continue-task' AND a.expires_at > ?
        AND NOT EXISTS (SELECT 1 FROM notifications_events WHERE id = ? || '-review:' || ? || ':' || a.id)
      ORDER BY a.expires_at LIMIT 50`);
    const at = now();
    const approvals = list.all(at, channel, pairing.id) as Approval[];
    for (const { id, expiresAt, taskId } of approvals) {
      enqueue({ channels: [channel], event: { id: `${channel}-review:${pairing.id}:${id}`, name: 'task-waiting', at,
        severity: 'high', title: 'Task review ready', body: 'Open Work in Do It For Me to review the task.', target: { kind: 'task', id: taskId },
        messagingPairingIds: { [channel]: pairing.id }, approval: { id, expiresAt } } });
    }
  };
}

function notificationText({ event }: { event: DesktopNotification }) {
  if (event.scheduleDelivery) {
    const text = event.title + '\n\n' + event.body;
    return text.length <= 3900 ? text : text.slice(0, 3850) + '\n\nFull result in Do It For Me.';
  }
  if (event.name === 'task-waiting' && event.approval) {
    const reference = reviewReference({ id: event.approval.id });
    return `Do It For Me needs your review. Open Work and check review ${reference}.\n\n`
      + 'After reading the review, reply to this message with approve or reject. If you approve, open Do It For Me to continue.';
  }
  const title = event.name === 'schedule-finished' ? event.title : triggerLabels[event.name];
  return `Do It For Me · ${title}\nOpen Do It For Me to see details.`;
}

function bindOutboundRoute({ db, messaging, now, channel, enabled }: Ports): SupplementalNotificationChannel['route'] {
  const pending = db.prepare("SELECT 1 FROM task_approvals WHERE task_id = ? AND state = 'pending' AND expires_at > ?");
  return ({ event }) => {
    const pairing = enabled() ? messaging.pairing() : undefined;
    if (!pairing || event.at < pairing.pairedAt) return;
    if (event.name === 'task-waiting' && event.target.kind === 'task' && pending.get(event.target.id, now())) return;
    return { ...event, messagingPairingIds: { ...event.messagingPairingIds, [channel]: pairing.id } };
  };
}

export function bindMessagingNotifications(ports: Ports): SupplementalNotificationChannel {
  const { messaging, channel, legacyEvents, enabled } = ports;
  const pairingIdFor = (event: DesktopNotification) => event.messagingPairingIds?.[channel] ?? (legacyEvents ? event.messagingPairingId : undefined);
  return {
    id: channel,
    collect: bindApprovalPrompts(ports),
    route: bindOutboundRoute(ports),
    eligible: ({ event }) => Boolean(enabled() && pairingIdFor(event) && messaging.pairing()?.id === pairingIdFor(event)),
    adapter: {
      send: ({ event }) => {
        const pairingId = pairingIdFor(event);
        if (!enabled() || !pairingId) return Promise.resolve({ kind: 'permanent-failure' });
        return messaging.send({ pairingId, text: notificationText({ event }),
          ...(event.name === 'task-waiting' && event.approval ? { approval: event.approval } : {}) });
      },
    },
  };
}
