import type { AdminUi } from './ports.ts';
import { useState, type MouseEvent, type ReactNode } from 'react';
import { dashboardPage, readTaskLocation, type DashboardItem, type DashboardSummary } from '@difm/contracts';
import { notificationSeverityLabels, statusLabels } from '@difm/contracts';
import './dashboard.css';

function markOpened(event: MouseEvent<HTMLAnchorElement>, item: DashboardItem, markRead: MarkRead) {
  if (item.kind !== 'notification' || item.href.startsWith('#/' + dashboardPage)
    || event.button !== 0 || event.ctrlKey || event.metaKey || event.altKey || event.shiftKey) return;
  void markRead(item.id).catch((error: unknown) => { if (!(error instanceof Error)) return; });
}

type MarkRead = (id: string) => Promise<unknown>;
const actionLabels: Partial<Record<DashboardItem['kind'], string>> = { 'chat-approval': 'Review', 'action-item': 'Review', 'pdf-signing': 'Sign',
  'learned-memory': 'Review', 'learned-skill': 'Review' };

const learnedLabels: Partial<Record<DashboardItem['kind'], string>> = { 'learned-memory': 'Learned memory', 'learned-skill': 'Skill change' };

function calendarTime(item: DashboardItem, time: Intl.DateTimeFormat, t: ReturnType<AdminUi['useT']>) {
  if (item.allDay) return t('All day');
  if (item.at === undefined) return null;
  return <time key="at" dateTime={new Date(item.at).toISOString()}>{time.format(item.at)}</time>;
}

function RowMeta({ ui, item, time, day }: { item: DashboardItem; time: Intl.DateTimeFormat; day: Intl.DateTimeFormat } & { ui: AdminUi }) {
  const { useI18n } = ui;
  const { t } = useI18n();
  const parts: ReactNode[] = [];
  if (item.kind === 'calendar-event') parts.push(calendarTime(item, time, t));
  const learned = learnedLabels[item.kind];
  if (learned) parts.push(t(learned));
  if (item.kind === 'task' && item.date) parts.push(<time key="d" dateTime={item.date}>{day.format(new Date(item.date))}</time>);
  if (readTaskLocation(item.href)?.inbox && item.status) parts.push(t(statusLabels[item.status]));
  if (item.detail) parts.push(item.detail);
  return parts.length ? <span className="difm-dashboard-meta">{parts.filter(Boolean).map((part, index) => <span key={index}>{part}</span>)}</span> : null;
}

function DashboardRow({ ui, item, time, day, markRead }: { item: DashboardItem; time: Intl.DateTimeFormat; day: Intl.DateTimeFormat; markRead: MarkRead } & { ui: AdminUi }) {
  const { useI18n } = ui;
  const { t } = useI18n();
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const run = () => { setBusy(true); setFailed(false); void markRead(item.id).catch((error: unknown) => setFailed(error !== null)).finally(() => setBusy(false)); };
  const title = item.kind === 'notification' ? t(item.title) : item.title;
  return <li className="difm-dashboard-row" data-severity={item.severity}>
    {item.severity && (item.severity === 'critical' || item.severity === 'high')
      && <strong className="difm-dashboard-severity" data-severity={item.severity}>{t(notificationSeverityLabels[item.severity])}</strong>}
    <span className="difm-dashboard-text">
      <a className="difm-dashboard-title" href={item.href} title={title} onClick={(event) => markOpened(event, item, markRead)}>{title}</a>
      <RowMeta ui={ui} item={item} time={time} day={day} />
    </span>
    <span className="difm-dashboard-actions">
      {item.kind === 'notification' && <button type="button" className="difm-button" disabled={busy}
        onClick={run}>{t('Mark read')}</button>}
      <a className="difm-button is-tonal" href={item.href} onClick={(event) => markOpened(event, item, markRead)}>{t(actionLabels[item.kind] ?? 'Open')}</a>
      {failed && <span role="alert">{t('Could not mark the notification read.')}</span>}
    </span>
  </li>;
}

function DashboardList({ ui, markRead, items, empty, timeZone }: { markRead: MarkRead; items: DashboardItem[]; empty: string; timeZone: string } & { ui: AdminUi }) {
  const { useI18n, Glyph } = ui;
  const { locale } = useI18n();
  if (!items.length) return <p className="difm-dashboard-empty"><Glyph name="checkbox-circle-line" size={16} />{empty}</p>;
  const time = new Intl.DateTimeFormat(locale, { hour: 'numeric', minute: '2-digit', timeZone });
  const day = new Intl.DateTimeFormat(locale, { month: 'short', day: 'numeric', timeZone: 'UTC' });
  return <ul className="difm-dashboard-list">{items.map((item) => <DashboardRow ui={ui} markRead={markRead} key={item.kind + ':' + item.id} item={item} time={time} day={day} />)}</ul>;
}

type Section = Pick<DashboardSummary['notifications'], 'count' | 'items'>;

function DashboardCard({ ui, markRead, heading, data, empty, timeZone, wide, urgent, children }: { markRead: MarkRead;
  heading: string; data: Section; empty: string; timeZone: string; wide?: boolean; urgent?: boolean; children?: ReactNode;
} & { ui: AdminUi }) {
  const { useI18n } = ui;
  const { locale, t } = useI18n();
  const shown = data.items.length;
  return <section className={`difm-card difm-dashboard-card${wide ? ' difm-dashboard-wide' : ''}`} data-urgent={urgent && data.count > 0 ? 'true' : undefined}>
    <h2>{heading} <span className="difm-count">{new Intl.NumberFormat(locale).format(data.count)}</span></h2>
    {children}
    <DashboardList ui={ui} markRead={markRead} items={data.items} empty={empty} timeZone={timeZone} />
    {data.count > shown && <p className="difm-dashboard-more">{t('Showing {v1} of {v2}', { v1: shown, v2: data.count })}</p>}
  </section>;
}

function DashboardCards({ ui, markRead, summary, calendarExtra }: { markRead: MarkRead; summary: DashboardSummary; calendarExtra?: ReactNode } & { ui: AdminUi }) {
  const { useI18n } = ui;
  const { t } = useI18n();
  const { timeZone } = summary;
  return <div className="difm-dashboard-cards">
    <DashboardCard ui={ui} markRead={markRead} heading={t('Urgent notifications')} data={summary.notifications} empty={t('No urgent unread notifications.')} timeZone={timeZone} wide urgent />
    <DashboardCard ui={ui} markRead={markRead} heading={t('Approvals waiting')} data={summary.approvals} empty={t('No approvals waiting.')} timeZone={timeZone} urgent />
    <DashboardCard ui={ui} markRead={markRead} heading={t('Overdue to-dos')} data={summary.todos.overdue} empty={t('No overdue to-dos.')} timeZone={timeZone} />
    <DashboardCard ui={ui} markRead={markRead} heading={t('To-dos due today')} data={summary.todos.dueToday} empty={t('No to-dos due today.')} timeZone={timeZone} />
    <DashboardCard ui={ui} markRead={markRead} heading={t('Today’s calendar')} data={summary.calendar} empty={t('No calendar events or tasks today.')} timeZone={timeZone}>
      {summary.calendar.sync === 'error' && <p className="difm-dashboard-empty" role="status">{t('Calendar refresh failed. Showing the last available events.')}</p>}
      {calendarExtra}
    </DashboardCard>
    <DashboardCard ui={ui} markRead={markRead} heading={t('Schedule errors in the last 24 hours')} data={summary.schedules} empty={t('No schedule errors in the last 24 hours.')} timeZone={timeZone} />
    <DashboardCard ui={ui} markRead={markRead} heading={t('PDFs waiting for signing')} data={summary.signing} empty={t('No PDFs waiting for signing.')} timeZone={timeZone} />
    <DashboardCard ui={ui} markRead={markRead} heading={t('Needs you')} data={summary.inbox} empty={t('Nothing is waiting on you.')} timeZone={timeZone} />
  </div>;
}

function DashboardSummaryLine({ ui, summary }: { summary: DashboardSummary } & { ui: AdminUi }) {
  const { useI18n, Glyph } = ui;
  const { t } = useI18n();
  const needs = summary.notifications.count + summary.approvals.count + summary.todos.overdue.count;
  return <p className="difm-dashboard-summary" data-calm={needs === 0 ? 'true' : undefined} role="status">
    <Glyph name={needs ? 'notification-3-line' : 'checkbox-circle-line'} size={18} />
    {needs ? t('{v1} things need you now', { v1: needs }) : t('All caught up. Nothing needs you right now.')}
  </p>;
}

export function Dashboard({ ui, calendarExtra, summary, failed, publication, markRead }: {
  calendarExtra?: ReactNode; summary?: DashboardSummary; failed: boolean; publication?: { 'data-difm-context-dashboard': string }; markRead: MarkRead;
} & { ui: AdminUi }) {
  const { useI18n, PageHeading } = ui;
  const { t } = useI18n();
  return <div className="difm-page difm-dashboard" {...publication}>
    <PageHeading title={t('Dashboard')} />
    {failed && <p role="alert">{t('Could not load the Dashboard. It will retry automatically.')}</p>}
    {summary && <DashboardSummaryLine ui={ui} summary={summary} />}
    {summary ? <DashboardCards ui={ui} markRead={markRead} summary={summary} calendarExtra={calendarExtra} /> : !failed && <p role="status">{t('Loading dashboard…')}</p>}
  </div>;
}
