import { useI18n } from '@jini-ai/ui';
import { useEffect, useState, type MouseEvent, type ReactNode } from 'react';
import { dashboardPage, type DashboardItem, type DashboardSummary } from '../../contracts/dashboard.ts';
import { notificationSeverityLabels } from '../../contracts/notifications.ts';
import { statusLabels } from '../../contracts/tasks.ts';
import { pageDashboard } from '../../features/first-call/renderer/index.ts';
import { invoke, readBridge } from '../bridge.ts';
import { useNotificationParameter } from './notifications/notification-location.ts';
import { PageHeading } from './PageLayout.tsx';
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

function DashboardRow({ item, time, day }: { item: DashboardItem; time: Intl.DateTimeFormat; day: Intl.DateTimeFormat }) {
  const { t } = useI18n();
  const inboxStatus = item.href.startsWith('#/work-inbox') ? item.status : undefined;
  return <li>
    {item.severity && <strong className="difm-dashboard-severity" data-severity={item.severity}>{t(notificationSeverityLabels[item.severity])}</strong>}
    <a href={item.href} onClick={(event) => markOpened(event, item)}>
      {item.kind === 'notification' ? t(item.title) : item.title}
    </a>
    {item.detail && <p>{item.detail}</p>}
    {item.kind === 'calendar-event' && <CalendarTime item={item} time={time} />}
    {item.kind === 'task' && item.date && <p><time dateTime={item.date}>{day.format(new Date(item.date))}</time></p>}
    {inboxStatus && <p>{t(statusLabels[inboxStatus])}</p>}
  </li>;
}

function CalendarTime({ item, time }: { item: DashboardItem; time: Intl.DateTimeFormat }) {
  const { t } = useI18n();
  if (item.allDay) return <p>{t('All day')}</p>;
  return item.at === undefined ? null : <p><time dateTime={new Date(item.at).toISOString()}>{time.format(item.at)}</time></p>;
}

function DashboardList({ items, empty, timeZone }: { items: DashboardItem[]; empty: string; timeZone: string }) {
  const { locale } = useI18n();
  if (!items.length) return <p className="difm-dashboard-empty">{empty}</p>;
  const time = new Intl.DateTimeFormat(locale, { hour: 'numeric', minute: '2-digit', timeZone });
  const day = new Intl.DateTimeFormat(locale, { month: 'short', day: 'numeric', timeZone: 'UTC' });
  return <ul className="difm-dashboard-list">{items.map((item) => <DashboardRow key={item.kind + ':' + item.id} item={item} time={time} day={day} />)}</ul>;
}

type Section = Pick<DashboardSummary['notifications'], 'count' | 'items'>;

function DashboardCard({ heading, data, empty, timeZone, wide, children }: {
  heading: string; data: Section; empty: string; timeZone: string; wide?: boolean; children?: ReactNode;
}) {
  const { locale } = useI18n();
  return <section className={wide ? 'difm-card difm-dashboard-wide' : 'difm-card'}>
    <h2>{heading} <span className="difm-count">{new Intl.NumberFormat(locale).format(data.count)}</span></h2>
    {children}
    <DashboardList items={data.items} empty={empty} timeZone={timeZone} />
  </section>;
}

function DashboardCards({ summary }: { summary: DashboardSummary }) {
  const { t } = useI18n();
  const { timeZone } = summary;
  return <div className="difm-dashboard-cards">
    <DashboardCard heading={t('Urgent notifications')} data={summary.notifications} empty={t('No urgent unread notifications.')} timeZone={timeZone} wide />
    <DashboardCard heading={t('Approvals waiting')} data={summary.approvals} empty={t('No approvals waiting.')} timeZone={timeZone} />
    <DashboardCard heading={t('Overdue to-dos')} data={summary.todos.overdue} empty={t('No overdue to-dos.')} timeZone={timeZone} />
    <DashboardCard heading={t('To-dos due today')} data={summary.todos.dueToday} empty={t('No to-dos due today.')} timeZone={timeZone} />
    <DashboardCard heading={t('Today’s calendar')} data={summary.calendar} empty={t('No calendar events or tasks today.')} timeZone={timeZone}>
      {summary.calendar.sync === 'error' && <p className="difm-dashboard-empty" role="status">{t('Google Calendar refresh failed. Showing the last available events.')}</p>}
    </DashboardCard>
    <DashboardCard heading={t('Schedule errors in the last 24 hours')} data={summary.schedules} empty={t('No schedule errors in the last 24 hours.')} timeZone={timeZone} />
    <DashboardCard heading={t('PDFs waiting for signing')} data={summary.signing} empty={t('No PDFs waiting for signing.')} timeZone={timeZone} />
    <DashboardCard heading={t('Inbox waiting on you')} data={summary.inbox} empty={t('Nothing in the inbox is waiting on you.')} timeZone={timeZone} />
  </div>;
}

export default function Dashboard() {
  const { t } = useI18n();
  const { summary, failed } = useDashboard();
  const notification = useNotificationParameter({ key: 'notification' });
  useEffect(() => {
    if (notification) void invoke('notification.open', { id: notification }).catch(() => {});
  }, [notification]);
  return <div className="difm-page difm-dashboard" {...(summary && pageDashboard(summary))}>
    <PageHeading title={t('Dashboard')} />
    {failed && <p role="alert">{t('Could not load the Dashboard. It will retry automatically.')}</p>}
    {summary ? <DashboardCards summary={summary} /> : !failed && <p role="status">{t('Loading dashboard…')}</p>}
  </div>;
}
