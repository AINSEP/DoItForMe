import { useI18n } from '@jini-ai/ui';
import { useId } from 'react';
import { IconButton } from '../../../renderer/components/IconButton.tsx';
import type { CalendarEntry, CalendarRead, PanelTab } from '../contracts/index.ts';

export const sources = { task: 'Tasks', schedule: 'Schedules', google: 'Google Calendar' } as const;
export const sourceType = { task: 'Task due', schedule: 'Schedule', google: 'Google event' } as const;

export function recurrenceLabel(entry: CalendarEntry) {
  if (entry.source === 'schedule' && entry.allDay) {
    return entry.recurrence === 'hourly' ? 'Runs every hour' : 'Runs more than once within six hours';
  }
}

const status = { write: 'Connected', read: 'Read only', unavailable: 'Disconnected' } as const;
const tabs = { events: 'Events', sources: 'Sources' } as const;

function eventDate(locale: string, start: string, allDay: boolean) {
  return new Intl.DateTimeFormat(locale, allDay ? { dateStyle: 'medium', timeZone: 'UTC' }
    : { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(start));
}

type Props = {
  data: CalendarRead; tab: PanelTab; entry?: CalendarEntry;
  select: (id: string | null) => void; tabTo: (tab: PanelTab) => void;
  edit: (entry: CalendarEntry) => void;
};

export function CalendarSidePanel({ data, tab, entry, select, tabTo, edit }: Props) {
  const { t } = useI18n();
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
      {tab === 'sources' ? <SourceList google={data.google} /> : <EventDetails data={data} entry={entry} select={select} edit={edit} />}
    </div>
  </aside>;
}

function SourceList({ google }: Pick<CalendarRead, 'google'>) {
  const { t } = useI18n();
  return <>
        <ul className="difm-calendar-sources">
          {Object.entries(sources).map(([source, label]) => <li key={source} className={'difm-calendar-source-' + source}>
            <span className="difm-calendar-dot" aria-hidden="true" />{t(label)}
            {source === 'google' && <span className="difm-calendar-badge">{t(status[google])}</span>}
          </li>)}
        </ul>
        {google !== 'write' && <p>{t('Manage Google Calendar access in Integrations.')}</p>}
      </>;
}

type DetailsProps = Omit<Props, 'tab' | 'tabTo'>;

function SelectedEvent({ data, entry, select, edit }: DetailsProps & { entry: CalendarEntry }) {
  const { t, locale } = useI18n();
  const repeat = recurrenceLabel(entry);
  return <div className="difm-calendar-details">
        <div className="difm-calendar-detail-top">
          <span className={'difm-calendar-badge difm-calendar-source-' + entry.source}>{t(sourceType[entry.source])}</span>
          <IconButton label={t('Clear selection')} icon="close-line" onClick={() => select(null)} />
        </div>
        <h2>{entry.title}</h2>
        <p>{eventDate(locale, entry.start, entry.allDay)}</p>
        {repeat && <p>{t(repeat)}</p>}
        {entry.source === 'google' && <>
          <p>{t(entry.allDay ? 'End date (exclusive)' : 'End')} · {eventDate(locale, entry.end, entry.allDay)}</p>
          {entry.location && <p>{entry.location}</p>}
        </>}
        {(entry.source === 'task' || (entry.source === 'google' && data.canUpdate)) &&
          <button type="button" onClick={() => edit(entry)}>{t(entry.source === 'task' ? 'Move task due date' : 'Edit event')}</button>}
      </div>;
}

function EventDetails({ entry, ...props }: DetailsProps) {
  const { data, select } = props;
  const { t, locale } = useI18n();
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
