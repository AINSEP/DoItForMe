import type { DatabaseSync } from 'node:sqlite';
import type { ApprovalTarget, createMessaging } from '@difm/messaging';
import { reviewReference } from '../contracts/messaging.ts';
import { triggerLabels, type DesktopNotification } from '../contracts/notifications.ts';
import type { SupplementalNotificationChannel } from './notification-channel-registration.ts';

const channel = 'telegram';
type Messaging = ReturnType<typeof createMessaging>;
type Ports = { db: DatabaseSync; messaging: Messaging; now: () => number };
type Approval = ApprovalTarget & { taskId: string };

function bindApprovalPrompts({ db, messaging, now }: Ports): SupplementalNotificationChannel['collect'] {
  let list: ReturnType<DatabaseSync['prepare']> | undefined;
  return ({ enqueue }) => {
    const pairing = messaging.pairing();
    if (!pairing) return;
    list ??= db.prepare(`SELECT a.id, a.expires_at AS expiresAt, a.task_id AS taskId FROM task_approvals a
      WHERE a.state = 'pending' AND a.action = 'continue-task' AND a.expires_at > ?
        AND NOT EXISTS (SELECT 1 FROM notifications_events WHERE id = 'telegram-review:' || ? || ':' || a.id)
      ORDER BY a.expires_at LIMIT 50`);
    const at = now();
    const approvals = list.all(at, pairing.id) as Approval[];
    for (const { id, expiresAt, taskId } of approvals) {
      enqueue({ channels: [channel], event: { id: `telegram-review:${pairing.id}:${id}`, name: 'task-waiting', at,
        title: 'Task review ready', body: 'Open Work in DIFM to review the task.', target: { kind: 'task', id: taskId },
        messagingPairingId: pairing.id, approval: { id, expiresAt } } });
    }
  };
}

function notificationText({ event }: { event: DesktopNotification }) {
  if (event.name === 'task-waiting' && event.approval) {
    const reference = reviewReference({ id: event.approval.id });
    return `DIFM needs your review. Open Work and check review ${reference}.\n\n`
      + 'After reading the review, reply to this message with approve or reject. If you approve, open DIFM to continue.';
  }
  const title = event.name === 'schedule-finished' ? event.title : triggerLabels[event.name];
  return `DIFM · ${title}\nOpen Do It For Me to see details.`;
}

function bindOutboundRoute({ db, messaging, now }: Ports): SupplementalNotificationChannel['route'] {
  const pending = db.prepare("SELECT 1 FROM task_approvals WHERE task_id = ? AND state = 'pending' AND expires_at > ?");
  return ({ event }) => {
    const pairing = messaging.pairing();
    if (!pairing || event.at < pairing.pairedAt) return;
    if (event.name === 'task-waiting' && event.target.kind === 'task' && pending.get(event.target.id, now())) return;
    return { ...event, messagingPairingId: pairing.id };
  };
}

export function bindMessagingNotifications(ports: Ports): SupplementalNotificationChannel {
  const { messaging } = ports;
  return {
    id: channel,
    collect: bindApprovalPrompts(ports),
    route: bindOutboundRoute(ports),
    eligible: ({ event }) => Boolean(event.messagingPairingId && messaging.pairing()?.id === event.messagingPairingId),
    adapter: {
      send: ({ event }) => {
        if (!event.messagingPairingId) return Promise.resolve({ kind: 'permanent-failure' });
        return messaging.send({ pairingId: event.messagingPairingId, text: notificationText({ event }),
          ...(event.name === 'task-waiting' && event.approval ? { approval: event.approval } : {}) });
      },
    },
  };
}
