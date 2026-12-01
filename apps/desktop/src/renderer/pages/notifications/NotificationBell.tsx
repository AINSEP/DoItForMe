import { useId, useRef, useState } from 'react';
import type { DeliveryStatus, NotificationEntry } from '@difm/notifications';
import type { DesktopNotification, NotificationInbox, NotificationsBridge } from '../../../contracts/notifications.ts';
import { taskError } from '../tasks/task-query.ts';
import { useNotificationInbox } from './notification-inbox.ts';
import { notificationHash } from './notification-location.ts';
import './notifications.css';

type Action = { action: 'read'; id?: string } | { action: 'retry'; id: string };
const deliveryLabels: Record<DeliveryStatus, string> = {
  pending: 'Desktop delivery queued',
  leased: 'Sending to desktop',
  dispatching: 'Sending to desktop',
  delivered: 'Sent to desktop',
  denied: 'Desktop delivery skipped',
  failed: 'Desktop delivery failed',
  uncertain: 'Desktop delivery unknown',
};

function InboxItem({ entry, act, dismiss }: {
  entry: NotificationEntry<DesktopNotification>; act: (request: Action) => void; dismiss: () => void;
}) {
  const { event, status, attempts, readAt } = entry;
  const date = new Date(event.at);
  return <li className="difm-notification-item" data-unread={readAt === null}>
    <a href={notificationHash({ target: event.target })} onClick={() => { act({ action: 'read', id: event.id }); dismiss(); }}>
      <strong>{event.title}</strong><span>{event.body}</span>
      {event.approval && <small>Expires {new Date(event.approval.expiresAt).toLocaleString()}</small>}
    </a>
    <div className="difm-notification-meta">
      <time dateTime={date.toISOString()}>{date.toLocaleString()}</time>
      <span>{deliveryLabels[status]}{attempts > 1 && ` · ${attempts} attempts`}</span>
      {status === 'failed' && <button type="button" className="difm-button" onClick={() => act({ action: 'retry', id: event.id })}>Retry delivery</button>}
    </div>
  </li>;
}

function InboxPanel({ id, snapshot, error, act, dismiss }: {
  id: string; snapshot: NotificationInbox | undefined; error: string; act: (request: Action) => void; dismiss: () => void;
}) {
  return <section className="difm-notification-inbox" id={id} aria-label="Notification inbox">
    <header><h2>Recent notifications</h2>{Boolean(snapshot?.unread) && <button type="button" className="difm-button"
      onClick={() => act({ action: 'read' })}>Mark all read</button>}</header>
    {error && <p role="alert">{error}</p>}
    {snapshot ? <ul>{snapshot.entries.map((entry) => <InboxItem key={entry.event.id} entry={entry} act={act} dismiss={dismiss} />)}</ul>
      : !error && <p role="status">Loading notifications…</p>}
    {snapshot?.entries.length === 0 && <p>No notifications yet.</p>}
  </section>;
}

export function NotificationBell({ bridge }: { bridge: NotificationsBridge }) {
  const [open, setOpen] = useState(false);
  const { snapshot, error, report } = useNotificationInbox({ bridge });
  const trigger = useRef<HTMLButtonElement>(null);
  const panelId = useId();
  const unread = snapshot?.unread ?? 0;
  const label = unread ? `Notifications, ${unread} unread` : 'Notifications';
  const act = (request: Action) => {
    void bridge.request(request).catch((error: unknown) => report(taskError({ error })));
  };
  const dismiss = () => { setOpen(false); trigger.current?.focus(); };
  return <div className="difm-notification-bell" onBlur={(event) => {
    if (!event.currentTarget.contains(event.relatedTarget)) setOpen(false);
  }} onKeyDown={(event) => { if (event.key === 'Escape' && open) { event.stopPropagation(); dismiss(); } }}>
    <button ref={trigger} type="button" className="difm-icon-button" aria-label={label} title={label}
      aria-expanded={open} aria-controls={open ? panelId : undefined} onClick={() => setOpen(!open)}>
      <i className="ri-notification-3-line" aria-hidden="true" />
      {unread > 0 && <span className="difm-notification-badge" aria-hidden="true">{unread > 99 ? '99+' : unread}</span>}
    </button>
    {open && <InboxPanel id={panelId} snapshot={snapshot} error={error} act={act} dismiss={dismiss} />}
  </div>;
}
