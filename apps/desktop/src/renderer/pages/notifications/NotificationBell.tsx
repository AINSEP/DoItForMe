import { useI18n, useT } from '@jini-ai/ui';
import { IconButton } from '../../components/IconButton.tsx';
import { useId, useRef, useState } from 'react';
import { marked } from 'marked';
import type { DeliveryStatus, NotificationEntry } from '@difm/notifications';
import type { DesktopNotification, NotificationInbox, NotificationsBridge } from '../../../contracts/notifications.ts';
import { externalLink } from '../../../contracts/external-link.ts';
import { shortUrl } from '../../components/LinkedText.tsx';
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

function NotificationBody({ body }: { body: string }) {
  const t = useT();
  return <p className="difm-notification-body">{marked.Lexer.lexInline(body).map((token, index) => {
    const url = token.type === 'link' && externalLink(token.href);
    if (!url) return token.raw;
    return <a key={index} className="difm-inline-link" href={url.href} target="_blank" rel="noopener noreferrer" title={url.href}
      aria-label={t('Open link at {host}', { host: url.hostname })}>
      {shortUrl(url.href)}
    </a>;
  })}</p>;
}

function InboxBody({ event, markRead }: { event: DesktopNotification; markRead: () => void }) {
  const t = useT();
  if (!event.watchPosts?.length) return <NotificationBody body={t(event.body)} />;
  return <ul className="difm-notification-posts">
    {event.watchPosts.map(({ title, url }, index) => {
      const link = url && externalLink(url);
      return <li key={index}>{link ? <a className="difm-inline-link" href={link.href} target="_blank" rel="noopener noreferrer"
        onClick={markRead}>{title}</a> : title}</li>;
    })}
  </ul>;
}

function InboxTitle({ event, open }: { event: DesktopNotification; open: () => void }) {
  const t = useT();
  if (event.target.kind === 'inbox') return <span className="difm-notification-title">{t(event.title)}</span>;
  const post = event.watchPosts?.find(({ url }) => url)?.url;
  const link = post && externalLink(post);
  return <a className="difm-notification-open difm-notification-title"
    href={link ? link.href : notificationHash({ target: event.target })}
    target={link ? '_blank' : undefined} rel={link ? 'noopener noreferrer' : undefined} onClick={open}>{t(event.title)}</a>;
}

function InboxItem({ entry, act, dismiss }: {
  entry: NotificationEntry<DesktopNotification>; act: (request: Action) => void; dismiss: () => void;
}) {
  const { locale, t } = useI18n();
  const number = new Intl.NumberFormat(locale);
  const { event, status, attempts, readAt } = entry;
  const date = new Date(event.at);
  const failed = ['failed', 'denied', 'uncertain'].includes(status);
  const open = () => { act({ action: 'read', id: event.id }); dismiss(); };
  return <li className="difm-notification-item" data-unread={readAt === null}>
    <InboxTitle event={event} open={open} />
    <InboxBody event={event} markRead={open} />
    {event.approval && <small>{t('Expires {date}', { date: new Date(event.approval.expiresAt).toLocaleString(locale) })}</small>}
    <div className="difm-notification-meta">
      <time dateTime={date.toISOString()}>{date.toLocaleString(locale)}</time>
      <span className="difm-notification-status" data-tone={failed ? 'warning' : 'quiet'}>
        {t(status === 'delivered' && event.inboxOnly ? 'Available in the notification inbox' : deliveryLabels[status])}
        {attempts > 1 && status !== 'delivered' && <> · {t('{count} attempts', { count: number.format(attempts) })}</>}
      </span>
      {status === 'failed' && <button type="button" className="difm-notification-retry" onClick={() => act({ action: 'retry', id: event.id })}>{t('Retry delivery')}</button>}
    </div>
  </li>;
}

function InboxPanel({ id, snapshot, error, act, dismiss }: {
  id: string; snapshot: NotificationInbox | undefined; error: string; act: (request: Action) => void; dismiss: () => void;
}) {
  const t = useT();
  return <section className="difm-notification-inbox" id={id} aria-label={t('Notification inbox')}>
    <header><h2>{t('Recent notifications')}</h2><div className="difm-notification-header-actions">
      {Boolean(snapshot?.unread) && <button type="button" className="difm-button"
        onClick={() => act({ action: 'read' })}>{t('Mark all read')}</button>}
      <IconButton icon="close-line" label={t('Close notifications')} onClick={dismiss} />
    </div></header>
    {error && <p role="alert">{t(error)}</p>}
    {snapshot ? <ul>{snapshot.entries.map((entry) => <InboxItem key={entry.event.id} entry={entry} act={act} dismiss={dismiss} />)}</ul>
      : !error && <p role="status">{t('Loading notifications…')}</p>}
    {snapshot?.entries.length === 0 && <p>{t('No notifications yet.')}</p>}
  </section>;
}

export function NotificationBell({ bridge }: { bridge: NotificationsBridge }) {
  const { locale, t } = useI18n();
  const [open, setOpen] = useState(false);
  const { snapshot, error, report } = useNotificationInbox({ bridge, setOpen });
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
