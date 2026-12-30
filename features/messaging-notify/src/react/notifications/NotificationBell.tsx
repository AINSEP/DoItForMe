import { operationError } from '@difm/contracts';
import { useId, useRef, useState } from 'react';
import { marked } from 'marked';
import { useDismissOnOutsideOrEscape } from '@jini-ai/ui/browser';
import type { DeliveryStatus, DesktopNotification, NotificationEntry, NotificationInbox } from '@difm/contracts';
import { externalLink } from '@difm/contracts';
import type { BellUi, BellAction, NotificationReads } from '../ports.ts';
import { notificationHash } from '@difm/contracts';
import './notifications.css';

const deliveryLabels: Record<DeliveryStatus, string> = {
  pending: 'Desktop delivery queued',
  leased: 'Sending to desktop',
  dispatching: 'Sending to desktop',
  delivered: 'Sent to desktop',
  denied: 'Desktop delivery skipped',
  failed: 'Desktop delivery failed',
  uncertain: 'Desktop delivery unknown',
  cancelled: 'Desktop delivery cancelled',
};

function NotificationBody({ ui, body, follow }: { ui: BellUi; body: string; follow?: () => void }) {
  const t = ui.useT();
  return <p className="difm-notification-body">{marked.Lexer.lexInline(body).map((token, index) => {
    const url = token.type === 'link' && externalLink(token.href);
    if (!url) return token.raw;
    return <a key={index} className="difm-inline-link" href={url.href} target="_blank" rel="noopener noreferrer" title={url.href} onClick={follow}
      aria-label={t('Open link at {host}', { host: url.hostname })}>
      {ui.shortUrl(url.href)}
    </a>;
  })}</p>;
}

function InboxBody({ ui, event, markRead }: { ui: BellUi; event: DesktopNotification; markRead: () => void }) {
  const t = ui.useT();
  if (!event.watchPosts?.length) return <NotificationBody ui={ui} body={t(event.body)} follow={markRead} />;
  return <ul className="difm-notification-posts">
    {event.watchPosts.map(({ title, url }, index) => {
      const link = url && externalLink(url);
      return <li key={index}>{link ? <a className="difm-inline-link" href={link.href} target="_blank" rel="noopener noreferrer"
        onClick={markRead}>{title}</a> : title}</li>;
    })}
  </ul>;
}

function InboxTitle({ ui, event, open }: { ui: BellUi; event: DesktopNotification; open: () => void }) {
  const t = ui.useT();
  if (event.target.kind === 'inbox') return <span className="difm-notification-title">{t(event.title)}</span>;
  const post = event.watchPosts?.find(({ url }) => url)?.url;
  const link = post && externalLink(post);
  return <a className="difm-notification-open difm-notification-title"
    href={link ? link.href : notificationHash({ target: event.target })}
    target={link ? '_blank' : undefined} rel={link ? 'noopener noreferrer' : undefined} onClick={open}>{t(event.title)}</a>;
}

function InboxItem({ ui, entry, act, dismiss }: {
  ui: BellUi;
  entry: NotificationEntry<DesktopNotification>; act: (request: BellAction) => void; dismiss: () => void;
}) {
  const { locale, t } = ui.useI18n();
  const number = new Intl.NumberFormat(locale);
  const { event, status, attempts, readAt } = entry;
  const date = new Date(event.at);
  const failed = ['failed', 'denied', 'uncertain'].includes(status);
  const open = () => { act({ action: 'read', id: event.id }); dismiss(); };
  return <li className="difm-notification-item" data-unread={readAt === null}>
    <InboxTitle ui={ui} event={event} open={open} />
    <InboxBody ui={ui} event={event} markRead={open} />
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

function InboxPanel({ ui, id, snapshot, error, act, dismiss }: {
  ui: BellUi;
  id: string; snapshot: NotificationInbox | undefined; error: string; act: (request: BellAction) => void; dismiss: () => void;
}) {
  const t = ui.useT();
  return <section className="difm-notification-inbox" role="dialog" id={id} aria-label={t('Notification inbox')}>
    <header><h2>{t('Recent notifications')}</h2><div className="difm-notification-header-actions">
      {Boolean(snapshot?.unread) && <button type="button" className="difm-button"
        onClick={() => act({ action: 'read' })}>{t('Mark all read')}</button>}
      <ui.IconButton icon="close-line" label={t('Close notifications')} onClick={dismiss} />
    </div></header>
    {error && <p role="alert">{t(error)}</p>}
    {snapshot ? <ul>{snapshot.entries.map((entry) => <InboxItem ui={ui} key={entry.event.id} entry={entry} act={act} dismiss={dismiss} />)}</ul>
      : !error && <p role="status">{t('Loading notifications…')}</p>}
    {snapshot?.entries.length === 0 && <p>{t('No notifications yet.')}</p>}
  </section>;
}

export function NotificationBell({ ui, reads, useDismissHook = useDismissOnOutsideOrEscape }: {
  ui: BellUi; reads: NotificationReads; useDismissHook?: typeof useDismissOnOutsideOrEscape;
}) {
  const { locale, t } = ui.useI18n();
  const [open, setOpen] = useState(false);
  const { snapshot, error, report } = ui.useNotificationInbox({ reads, setOpen, actions: ui });
  const trigger = useRef<HTMLButtonElement>(null);
  const root = useRef<HTMLDivElement>(null);
  const panelId = useId();
  const unread = snapshot?.unread ?? 0;
  const number = new Intl.NumberFormat(locale);
  const label = unread ? t(new Intl.PluralRules(locale).select(unread) === 'one'
    ? 'Notifications, {count} unread notification'
    : 'Notifications, {count} unread notifications', { count: number.format(unread) }) : t('Notifications');
  const act = (request: BellAction) => {
    void ui.act(request).catch((error: unknown) => report(operationError({ error, fallback: 'The task operation could not finish.' })));
  };
  const changeOpen = (next: boolean) => {
    setOpen(next);
    void ui.setOpen(next).catch((error: unknown) => report(operationError({ error, fallback: 'The task operation could not finish.' })));
  };
  const dismiss = () => {
    changeOpen(false);
    trigger.current?.focus();
    // A press on plain page content moves focus to the body after this runs; bring it back to the bell.
    setTimeout(() => { if (document.activeElement === document.body) trigger.current?.focus(); });
  };
  // Focus can leave the bell while the inbox is open, so also listen outside it.
  useDismissHook({ onDismiss: dismiss }, { enabled: open, containerRef: root });
  return <div className="difm-notification-bell" ref={root} onBlur={(event) => {
    if (!event.currentTarget.contains(event.relatedTarget)) setOpen(false);
  }} onKeyDown={(event) => { if (event.key === 'Escape' && open) { event.stopPropagation(); dismiss(); } }}>
    <ui.IconButton ref={trigger} label={label} icon="notification-3-line"
      aria-expanded={open} aria-controls={open ? panelId : undefined} onClick={() => changeOpen(!open)}>
      {unread > 0 && <span className="difm-notification-badge" aria-hidden="true">
        {unread > 99 ? t('{count}+', { count: number.format(99) }) : number.format(unread)}
      </span>}
    </ui.IconButton>
    {open && <InboxPanel ui={ui} id={panelId} snapshot={snapshot} error={error} act={act} dismiss={dismiss} />}
  </div>;
}
