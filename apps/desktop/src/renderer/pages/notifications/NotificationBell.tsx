import { useI18n, useT } from '@jini-ai/ui';
import { IconButton } from '../../components/IconButton.tsx';
import { useId, useRef, useState } from 'react';
import type { DeliveryStatus, NotificationEntry } from '@difm/notifications';
import type { DesktopNotification, NotificationInbox, NotificationsBridge } from '../../../contracts/notifications.ts';
import { LinkedText } from '../../components/LinkedText.tsx';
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
  const { locale, t } = useI18n();
  const number = new Intl.NumberFormat(locale);
  const { event, status, attempts, readAt } = entry;
  const date = new Date(event.at);
  const failed = status === 'failed' || status === 'denied' || status === 'uncertain';
  return <li className="difm-notification-item" data-unread={readAt === null}>
    <a className="difm-notification-open" href={notificationHash({ target: event.target })} onClick={() => { act({ action: 'read', id: event.id }); dismiss(); }}>
      {t(event.title)}
    </a>
    <p className="difm-notification-body"><LinkedText text={t(event.body)} /></p>
    {event.approval && <small>{t('Expires {date}', { date: new Date(event.approval.expiresAt).toLocaleString(locale) })}</small>}
    <div className="difm-notification-meta">
      <time dateTime={date.toISOString()}>{date.toLocaleString(locale)}</time>
      <span className="difm-notification-status" data-tone={failed ? 'warning' : 'quiet'}>{t(deliveryLabels[status])}{attempts > 1 && <> · {t('{count} attempts', { count: number.format(attempts) })}</>}</span>
      {status === 'failed' && <button type="button" className="difm-notification-retry" onClick={() => act({ action: 'retry', id: event.id })}>{t('Retry delivery')}</button>}
    </div>
  </li>;
}

function InboxPanel({ id, snapshot, error, act, dismiss }: {
  id: string; snapshot: NotificationInbox | undefined; error: string; act: (request: Action) => void; dismiss: () => void;
}) {
  const t = useT();
  return <section className="difm-notification-inbox" id={id} aria-label={t('Notification inbox')}>
    <header><h2>{t('Recent notifications')}</h2>{Boolean(snapshot?.unread) && <button type="button" className="difm-button"
      onClick={() => act({ action: 'read' })}>{t('Mark all read')}</button>}</header>
    {error && <p role="alert">{t(error)}</p>}
    {snapshot ? <ul>{snapshot.entries.map((entry) => <InboxItem key={entry.event.id} entry={entry} act={act} dismiss={dismiss} />)}</ul>
      : !error && <p role="status">{t('Loading notifications…')}</p>}
    {snapshot?.entries.length === 0 && <p>{t('No notifications yet.')}</p>}
  </section>;
}

export function NotificationBell({ bridge }: { bridge: NotificationsBridge }) {
  const { locale, t } = useI18n();
  const [open, setOpen] = useState(false);
  const { snapshot, error, report } = useNotificationInbox({ bridge });
  const trigger = useRef<HTMLButtonElement>(null);
  const panelId = useId();
  const unread = snapshot?.unread ?? 0;
  const number = new Intl.NumberFormat(locale);
  const label = unread ? t(new Intl.PluralRules(locale).select(unread) === 'one'
    ? 'Notifications, {count} unread notification'
    : 'Notifications, {count} unread notifications', { count: number.format(unread) }) : t('Notifications');
  const act = (request: Action) => {
    void bridge.request(request).catch((error: unknown) => report(taskError({ error })));
  };
  const dismiss = () => { setOpen(false); trigger.current?.focus(); };
  return <div className="difm-notification-bell" onBlur={(event) => {
    if (!event.currentTarget.contains(event.relatedTarget)) setOpen(false);
  }} onKeyDown={(event) => { if (event.key === 'Escape' && open) { event.stopPropagation(); dismiss(); } }}>
    <IconButton ref={trigger} label={label} icon="notification-3-line"
      aria-expanded={open} aria-controls={open ? panelId : undefined} onClick={() => setOpen(!open)}>
      {unread > 0 && <span className="difm-notification-badge" aria-hidden="true">
        {unread > 99 ? t('{count}+', { count: number.format(99) }) : number.format(unread)}
      </span>}
    </IconButton>
    {open && <InboxPanel id={panelId} snapshot={snapshot} error={error} act={act} dismiss={dismiss} />}
  </div>;
}
