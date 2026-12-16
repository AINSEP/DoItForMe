import type { ReactNode } from 'react';
import type { CalendarUi } from '../../../../../apps/desktop/src/renderer/composition/calendar-ui.ts';
import { useId } from 'react';
import type { CalendarContext, CalendarEntry, CalendarRead, CalendarSource, PanelTab, SourceVisibilityChange } from '@difm/contracts/calendar';

export const sources = { task: 'Tasks', schedule: 'Schedules', event: 'Calendar events' } as const;
export const sourceType = { task: 'Task due', schedule: 'Schedule', event: 'Calendar event' } as const;

export function recurrenceLabel(entry: CalendarEntry) {
  if (entry.source === 'schedule' && entry.allDay) {
    return entry.recurrence === 'hourly' ? 'Runs every hour' : 'Runs more than once within six hours';
  }
}

const tabs = { events: 'Events', sources: 'Sources' } as const;

function eventDate(locale: string, start: string, allDay: boolean) {
  return new Intl.DateTimeFormat(locale, allDay ? { dateStyle: 'medium', timeZone: 'UTC' }
    : { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(start));
}

type Props = {
  ui: CalendarUi; editor?: ReactNode; notice?: { text: string; error?: boolean }; data: CalendarRead; tab: PanelTab; entry?: CalendarEntry;
  select: (id: string | null) => void; tabTo: (tab: PanelTab, change?: SourceVisibilityChange) => void;
  visibility?: CalendarContext['visibility'];
  edit: (entry: CalendarEntry) => void;
};

export function CalendarSidePanel({ ui, editor, notice, data, tab, entry, select, tabTo, visibility, edit }: Props) {
  const { t } = ui.useI18n();
  const id = useId();
  return <aside className="difm-calendar-panel" aria-label={t('Calendar sidebar')}>
    <div className="difm-calendar-tabs" role="tablist" aria-label={t('Calendar sidebar')}>
      {(['events', 'sources'] as const).map((name) =>
        <button key={name} id={id + name} role="tab" type="button" aria-selected={tab === name}
          aria-controls={id + '-panel'} tabIndex={tab === name ? 0 : -1}
          onKeyDown={(event) => {
            if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return;
            event.preventDefault();
            const other = event.key === 'Home' ? 'events' : event.key === 'End' ? 'sources' : name === 'events' ? 'sources' : 'events';
            tabTo(other);
            document.getElementById(id + other)?.focus();
          }}
          onClick={() => tabTo(name)}>{t(tabs[name])}</button>)}
    </div>
    <div id={id + '-panel'} role="tabpanel" aria-labelledby={id + tab} className="difm-calendar-panel-content">
      {tab === 'sources' ? <SourceList ui={ui} visibility={visibility} tabTo={tabTo} /> : editor ? <>
        {notice && <p className="difm-calendar-notice" role={notice.error ? 'alert' : 'status'}>{t(notice.text)}</p>}
        {editor}
      </> : <EventDetails ui={ui} data={data} entry={entry} select={select} edit={edit} />}
    </div>
  </aside>;
}

function SourceList({ ui, visibility, tabTo }: Pick<Props, 'ui' | 'visibility' | 'tabTo'>) {
  const { t } = ui.useI18n();
  return <ul className="difm-calendar-sources">
    {(Object.keys(sources) as CalendarSource[]).map((source) => (
      <li key={source} className={'difm-calendar-source-' + source}>
        <label>
          <input type="checkbox" {...ui.agentControl(`calendar-source-${source}`, t(sources[source]))}
            checked={visibility?.[source] ?? false} disabled={!visibility}
            onChange={(event) => tabTo('sources', { source, visible: event.currentTarget.checked })} />
          <span className="difm-calendar-dot" aria-hidden="true" />{t(sources[source])}
        </label>
      </li>
    ))}
  </ul>;
}

type DetailsProps = Omit<Props, 'tab' | 'tabTo' | 'editor' | 'visibility' | 'notice'>;

function SelectedEvent({ ui, data, entry, select, edit }: DetailsProps & { entry: CalendarEntry }) {
  const { t, locale } = ui.useI18n();
  const repeat = recurrenceLabel(entry);
  return <div className="difm-calendar-details">
        <div className="difm-calendar-detail-top">
          <span className={'difm-calendar-badge difm-calendar-source-' + entry.source}>{t(sourceType[entry.source])}</span>
          <ui.IconButton label={t('Clear selection')} icon="close-line" onClick={() => select(null)} />
        </div>
        <h2>{entry.title}</h2>
        <p>{eventDate(locale, entry.start, entry.allDay)}</p>
        {repeat && <p>{t(repeat)}</p>}
        {entry.source === 'event' && <>
          <p>{t(entry.allDay ? 'End date (exclusive)' : 'End')} · {eventDate(locale, entry.end, entry.allDay)}</p>
          {entry.location && <p>{entry.location}</p>}
          {entry.notes && <p>{entry.notes}</p>}
        </>}
        {(entry.source === 'task' || (entry.source === 'event' && data.canUpdate)) &&
          <button type="button" onClick={() => edit(entry)}>{t(entry.source === 'task' ? 'Move task due date' : 'Edit event')}</button>}
      </div>;
}

function EventDetails({ entry, ...props }: DetailsProps) {
  const { ui, data, select } = props;
  const { t, locale } = ui.useI18n();
  if (entry) return <SelectedEvent {...props} entry={entry} />;
  return data.entries.length ? <ul className="difm-calendar-entry-list">
        {data.entries.map((event) => <li key={event.id}>
          <button type="button" className={'difm-calendar-source-' + event.source} onClick={() => select(event.id)}>
            <span className="difm-calendar-dot" aria-hidden="true" />
            <span className="difm-calendar-entry-text"><strong>{event.title}</strong>
              <small>{t(recurrenceLabel(event) ?? sourceType[event.source])} · {eventDate(locale, event.start, event.allDay)}</small></span>
          </button>
        </li>)}
      </ul> : <p>{t('No entries in this range.')}</p>;
}
