import { useI18n } from '@jini-ai/ui';
import { useEffect, useState, type MouseEvent, type ReactNode } from 'react';
import { dashboardPage, type DashboardItem, type DashboardSummary } from '../../contracts/dashboard.ts';
import { notificationSeverityLabels } from '../../contracts/notifications.ts';
import { statusLabels } from '../../contracts/tasks.ts';
import { pageDashboard } from '../../features/first-call/renderer/index.ts';
import { invoke, readBridge } from '../bridge.ts';
import { useNotificationParameter } from '../shared/page-hash.ts';
import { Glyph } from '../shared/IconButton.tsx';
import { PageHeading } from '../shared/PageLayout.tsx';
import './dashboard.css';

function useDashboard() {
  const [summary, setSummary] = useState<DashboardSummary>();
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    const bridge = readBridge({ win: window });
    if (!bridge) { setFailed(true); return; }
    let active = true;
    let pending = false;
    let dirty = false;
    const refresh = () => {
      if (pending) { dirty = true; return; }
      pending = true;
      void invoke('dashboard.get', {}).then((data) => {
        if (active) { setSummary(data); setFailed(false); }
      }).catch(() => {
        if (active) setFailed(true);
      }).finally(() => {
        pending = false;
        if (active && dirty) { dirty = false; refresh(); }
      });
    };
    const sources = [bridge.notifications, bridge.chat.approvals, bridge.notes, bridge.tasks, bridge.calendar,
      bridge.schedules, bridge.pdf, bridge.phoneRuns, bridge.plugins, bridge.trash];
    const stops = sources.map((source) => source?.onChanged?.({ listener: refresh }));
    const timer = window.setInterval(refresh, 60_000);
    refresh();
    return () => { active = false; window.clearInterval(timer); stops.forEach((stop) => stop?.()); };
  }, []);
  return { summary, failed };
}

function markOpened(event: MouseEvent<HTMLAnchorElement>, item: DashboardItem) {
  if (item.kind !== 'notification' || item.href.startsWith('#/' + dashboardPage)
    || event.button !== 0 || event.ctrlKey || event.metaKey || event.altKey || event.shiftKey) return;
  void readBridge({ win: window })?.notifications?.request({ action: 'read', id: item.id }).catch(() => {});
}

const changedBridge = () => readBridge({ win: window });
const actionLabels: Partial<Record<DashboardItem['kind'], string>> = { 'chat-approval': 'Review', 'action-item': 'Review', 'pdf-signing': 'Sign' };

function RowMeta({ item, time, day }: { item: DashboardItem; time: Intl.DateTimeFormat; day: Intl.DateTimeFormat }) {
  const { t } = useI18n();
  const parts: ReactNode[] = [];
  if (item.kind === 'calendar-event') parts.push(item.allDay ? t('All day') : item.at === undefined ? null : <time key="at" dateTime={new Date(item.at).toISOString()}>{time.format(item.at)}</time>);
  if (item.kind === 'task' && item.date) parts.push(<time key="d" dateTime={item.date}>{day.format(new Date(item.date))}</time>);
  if (item.href.startsWith('#/work-inbox') && item.status) parts.push(t(statusLabels[item.status]));
  if (item.detail) parts.push(item.detail);
  return parts.length ? <span className="difm-dashboard-meta">{parts.filter(Boolean).map((part, index) => <span key={index}>{part}</span>)}</span> : null;
}

function DashboardRow({ item, time, day }: { item: DashboardItem; time: Intl.DateTimeFormat; day: Intl.DateTimeFormat }) {
  const { t } = useI18n();
  const [busy, setBusy] = useState(false);
  const run = (work: Promise<unknown> | undefined) => { setBusy(true); void (work ?? Promise.resolve()).catch(() => {}).finally(() => setBusy(false)); };
  const title = item.kind === 'notification' ? t(item.title) : item.title;
  return <li className="difm-dashboard-row" data-severity={item.severity}>
    {item.severity && (item.severity === 'critical' || item.severity === 'high')
      && <strong className="difm-dashboard-severity" data-severity={item.severity}>{t(notificationSeverityLabels[item.severity])}</strong>}
    <span className="difm-dashboard-text">
      <a className="difm-dashboard-title" href={item.href} title={title} onClick={(event) => markOpened(event, item)}>{title}</a>
      <RowMeta item={item} time={time} day={day} />
    </span>
    <span className="difm-dashboard-actions">
      {item.kind === 'notification' && <button type="button" className="difm-button" disabled={busy}
        onClick={() => run(changedBridge()?.notifications?.request({ action: 'read', id: item.id }))}>{t('Mark read')}</button>}
      <a className="difm-button is-tonal" href={item.href} onClick={(event) => markOpened(event, item)}>{t(actionLabels[item.kind] ?? 'Open')}</a>
    </span>
  </li>;
}

function DashboardList({ items, empty, timeZone }: { items: DashboardItem[]; empty: string; timeZone: string }) {
  const { locale } = useI18n();
  if (!items.length) return <p className="difm-dashboard-empty"><Glyph name="checkbox-circle-line" size={16} />{empty}</p>;
  const time = new Intl.DateTimeFormat(locale, { hour: 'numeric', minute: '2-digit', timeZone });
  const day = new Intl.DateTimeFormat(locale, { month: 'short', day: 'numeric', timeZone: 'UTC' });
  return <ul className="difm-dashboard-list">{items.map((item) => <DashboardRow key={item.kind + ':' + item.id} item={item} time={time} day={day} />)}</ul>;
}

type Section = Pick<DashboardSummary['notifications'], 'count' | 'items'>;

function DashboardCard({ heading, data, empty, timeZone, wide, urgent, children }: {
  heading: string; data: Section; empty: string; timeZone: string; wide?: boolean; urgent?: boolean; children?: ReactNode;
}) {
  const { locale, t } = useI18n();
  const shown = data.items.length;
  return <section className={`difm-card difm-dashboard-card${wide ? ' difm-dashboard-wide' : ''}`} data-urgent={urgent && data.count > 0 ? 'true' : undefined}>
    <h2>{heading} <span className="difm-count">{new Intl.NumberFormat(locale).format(data.count)}</span></h2>
    {children}
    <DashboardList items={data.items} empty={empty} timeZone={timeZone} />
    {data.count > shown && <p className="difm-dashboard-more">{t('Showing {v1} of {v2}', { v1: shown, v2: data.count })}</p>}
  </section>;
}

function DashboardCards({ summary, calendarExtra }: { summary: DashboardSummary; calendarExtra?: ReactNode }) {
  const { t } = useI18n();
  const { timeZone } = summary;
  return <div className="difm-dashboard-cards">
    <DashboardCard heading={t('Urgent notifications')} data={summary.notifications} empty={t('No urgent unread notifications.')} timeZone={timeZone} wide urgent />
    <DashboardCard heading={t('Approvals waiting')} data={summary.approvals} empty={t('No approvals waiting.')} timeZone={timeZone} urgent />
    <DashboardCard heading={t('Overdue to-dos')} data={summary.todos.overdue} empty={t('No overdue to-dos.')} timeZone={timeZone} />
    <DashboardCard heading={t('To-dos due today')} data={summary.todos.dueToday} empty={t('No to-dos due today.')} timeZone={timeZone} />
    <DashboardCard heading={t('Today’s calendar')} data={summary.calendar} empty={t('No calendar events or tasks today.')} timeZone={timeZone}>
      {summary.calendar.sync === 'error' && <p className="difm-dashboard-empty" role="status">{t('Calendar refresh failed. Showing the last available events.')}</p>}
      {calendarExtra}
    </DashboardCard>
    <DashboardCard heading={t('Schedule errors in the last 24 hours')} data={summary.schedules} empty={t('No schedule errors in the last 24 hours.')} timeZone={timeZone} />
    <DashboardCard heading={t('PDFs waiting for signing')} data={summary.signing} empty={t('No PDFs waiting for signing.')} timeZone={timeZone} />
    <DashboardCard heading={t('Inbox waiting on you')} data={summary.inbox} empty={t('Nothing in the inbox is waiting on you.')} timeZone={timeZone} />
  </div>;
}

function DashboardSummaryLine({ summary }: { summary: DashboardSummary }) {
  const { t } = useI18n();
  const needs = summary.notifications.count + summary.approvals.count + summary.todos.overdue.count;
  return <p className="difm-dashboard-summary" data-calm={needs === 0 ? 'true' : undefined} role="status">
    <Glyph name={needs ? 'notification-3-line' : 'checkbox-circle-line'} size={18} />
    {needs ? t('{v1} things need you now', { v1: needs }) : t('All caught up. Nothing needs you right now.')}
  </p>;
}

export default function Dashboard({ calendarExtra, useSummary = useDashboard, useNotification = useNotificationParameter }: {
  calendarExtra?: ReactNode; useSummary?: typeof useDashboard; useNotification?: typeof useNotificationParameter;
}) {
  const { t } = useI18n();
  const { summary, failed } = useSummary();
  const notification = useNotification({ key: 'notification' });
  useEffect(() => {
    if (notification) void invoke('notification.open', { id: notification }).catch(() => {});
  }, [notification]);
  return <div className="difm-page difm-dashboard" {...(summary && pageDashboard(summary))}>
    <PageHeading title={t('Dashboard')} />
    {failed && <p role="alert">{t('Could not load the Dashboard. It will retry automatically.')}</p>}
    {summary && <DashboardSummaryLine summary={summary} />}
    {summary ? <DashboardCards summary={summary} calendarExtra={calendarExtra} /> : !failed && <p role="status">{t('Loading dashboard…')}</p>}
  </div>;
}
