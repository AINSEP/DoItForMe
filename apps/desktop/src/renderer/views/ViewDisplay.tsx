import { useT } from '@jini-ai/ui';
import { useFormats } from '../i18n/index.ts';
import { useState } from 'react';
import type { CatalogProps } from '../../contracts/view-catalog.ts';

function formatDateTime(locale: string, { value, format }: Pick<CatalogProps<'DateTime'>, 'value' | 'format'>) {
  const time = /^\d\d:/u.test(value);
  const date = value.length === 10;
  const kind = time ? 'time' : date ? 'date' : format;
  const display = new Intl.DateTimeFormat(locale, {
    dateStyle: kind === 'time' ? undefined : 'medium',
    timeStyle: kind === 'date' ? undefined : 'short',
    timeZone: date || time ? 'UTC' : undefined,
  });
  const timestamp = new Date(time ? `2000-01-01T${value}Z` : value);
  return Number.isNaN(+timestamp) ? value : display.format(timestamp);
}

export function DateTime({ value, format, label }: CatalogProps<'DateTime'>) {
  const t = useT();
  const { locale } = useFormats();
  return <time dateTime={value}>{label && t('{label} · ', { label })}{formatDateTime(locale, { value, format })}</time>;
}

export function Timeline({ entries }: CatalogProps<'Timeline'>) {
  return <ol className="difm-view-timeline">{[...entries].sort((a, b) => a.date.localeCompare(b.date)).map((entry, index) =>
    <li key={index}><DateTime value={entry.date} /><strong>{entry.label}</strong>{entry.detail && <p>{entry.detail}</p>}</li>)}</ol>;
}



export function Calendar({ month, entries }: CatalogProps<'Calendar'>) {
  const { locale, number } = useFormats();
  const weekday = new Intl.DateTimeFormat(locale, { weekday: 'short', timeZone: 'UTC' });
  const weekdays = Array.from({ length: 7 }, (_, index) => weekday.format(Date.UTC(2024, 0, 7 + index)));
  const first = new Date(`${month}-01T00:00:00Z`);
  const next = new Date(first);
  next.setUTCMonth(first.getUTCMonth() + 1, 0);
  const byDay = new Map<string, string[]>();
  for (const { date, label } of entries) byDay.set(date, [...byDay.get(date) ?? [], label]);
  return <div className="difm-view-calendar">
    <h4>{new Intl.DateTimeFormat(locale, { month: 'long', year: 'numeric', timeZone: 'UTC' }).format(first)}</h4>
    <div className="difm-view-calendar-grid">
      {weekdays.map((day) => <strong key={day}>{day}</strong>)}
      {Array.from({ length: first.getUTCDay() }, (_, index) => <span key={`blank-${index}`} />)}
      {Array.from({ length: next.getUTCDate() }, (_, index) => {
        const date = `${month}-${String(index + 1).padStart(2, '0')}`;
        return <div key={date}><time dateTime={date}>{number(index + 1)}</time>
          {byDay.get(date)?.map((item, order) => <span key={order}>{item}</span>)}</div>;
      })}
    </div>
  </div>;
}

type DiffLine = { text: string; kind: 'same' | 'removed' | 'added' };

function diffLines(before: string, after: string): DiffLine[] {
  if (before === after) return before.split('\n').map((text) => ({ text, kind: 'same' }));
  const old = before ? before.split('\n') : [];
  const next = after ? after.split('\n') : [];
  const changed = (): DiffLine[] => [...old.map((text) => ({ text, kind: 'removed' as const })),
    ...next.map((text) => ({ text, kind: 'added' as const }))];
  if (old.length * next.length > 80_000) return changed();
  return walkDiff(old, next, commonLineCounts(old, next));
}

function commonLineCounts(old: string[], next: string[]) {
  const scores = Array.from({ length: old.length + 1 }, () => new Uint16Array(next.length + 1));
  for (let i = old.length - 1; i >= 0; i--) {
    for (let j = next.length - 1; j >= 0; j--) {
      scores[i]![j] = old[i] === next[j] ? scores[i + 1]![j + 1]! + 1 : Math.max(scores[i + 1]![j]!, scores[i]![j + 1]!);
    }
  }
  return scores;
}

function walkDiff(old: string[], next: string[], scores: Uint16Array[]): DiffLine[] {
  const lines: DiffLine[] = [];
  let i = 0;
  let j = 0;
  while (i < old.length || j < next.length) {
    if (i < old.length && old[i] === next[j]) { lines.push({ text: old[i++]!, kind: 'same' }); j++; }
    else if (j === next.length || (i < old.length && scores[i + 1]![j]! >= scores[i]![j + 1]!)) lines.push({ text: old[i++]!, kind: 'removed' });
    else lines.push({ text: next[j++]!, kind: 'added' });
  }
  return lines;
}

const diffSign = { same: ' ', removed: '−', added: '+' };

export function Diff({ before, after, title }: CatalogProps<'Diff'>) {
  return <figure className="difm-view-diff">{title && <figcaption>{title}</figcaption>}
    <pre>{diffLines(before, after).map(({ text, kind }, index) =>
      <span key={index} data-change={kind}>{diffSign[kind]} {text}{'\n'}</span>)}</pre></figure>;
}

const widgetPolicy = `<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; img-src data:; base-uri 'none'; form-action 'none'">`;

export function McpWidget({ title, resource, height = 320 }: CatalogProps<'McpUi'>) {
  const { t } = useFormats();
  const [loaded, setLoaded] = useState('');
  if (resource.mimeType === 'text/html') {
    return <iframe className="difm-view-frame" title={title} sandbox="" height={height} srcDoc={widgetPolicy + resource.text} />;
  }
  return loaded === resource.text ? <iframe className="difm-view-frame" title={title} sandbox="allow-scripts"
    referrerPolicy="no-referrer" allow="geolocation 'none'; camera 'none'; microphone 'none'; payment 'none'" height={height} src={loaded} />
    : <button type="button" className="difm-button" onClick={() => setLoaded(resource.text)}>
      {t('Load {title} from {host}', { title, host: new URL(resource.text).hostname })}
    </button>;
}
