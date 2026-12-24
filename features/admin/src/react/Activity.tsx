import type { AdminUi } from './ports.ts';
import { useEffect, useId, useState, type FormEvent } from 'react';
import { activityApprovals, activityOutcomes, activityRisks, activitySources, sectionsFor, type ActivityBridge, type ActivityQuery, type ActivityRow } from '@difm/contracts';
import { ActivityTable, principalName } from './ActivityTable.tsx';
import './activity.css';

const labels: Record<string, string> = {
  command: 'Chat command', native: 'Native tool', browser: 'Browser UI', read: 'Read', write: 'Write',
  destructive: 'Destructive', credential: 'Credential', unclassified: 'Unclassified', 'not-required': 'Not required',
  required: 'Required', pending: 'Pending', approved: 'Approved', declined: 'Declined', expired: 'Expired',
  abandoned: 'Abandoned', unknown: 'Unknown', completed: 'Completed', 'partial-failure': 'Partial failure',
  failed: 'Failed', denied: 'Denied', invalid: 'Invalid input', 'unknown-tool': 'Unknown command',
  'timed-out': 'Timed out', cancelled: 'Cancelled',
};

type Seen = { tool: string[]; principal: string[] };

/** Choices only ever grow: filtering narrows the loaded rows, and the picked choice must not vanish with them. */
function withSeen(seen: Seen, rows: readonly ActivityRow[]): Seen {
  const add = (known: string[], values: string[]) => [...new Set([...known, ...values])].filter(Boolean).sort();
  return { tool: add(seen.tool, rows.map(({ tool }) => tool)), principal: add(seen.principal, rows.map(({ principal }) => principal)) };
}

function FilterSelect({ ui, label, name, values, text = (value) => labels[value] ?? value }: {
  label: string; name: string; values: readonly string[]; text?: (value: string) => string;
} & { ui: AdminUi }) {
  const { useT } = ui;
  const t = useT();
  return <label>{label}<select name={name} defaultValue="">
    <option value="">{t('Any')}</option>
    {values.map((value) => <option key={value} value={value}>{t(text(value))}</option>)}
  </select></label>;
}

function ActivityFilters({ ui, view, seen, apply }: { view: ActivityQuery['view']; seen: Seen; apply: (query: ActivityQuery) => void } & { ui: AdminUi }) {
  const { useT, Glyph } = ui;
  const t = useT();
  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const filters = Object.fromEntries([...new FormData(event.currentTarget)].filter(([, value]) => String(value).trim()));
    apply({ ...filters, view });
  };
  return <form className="difm-card difm-activity-filters" onSubmit={submit} onReset={() => apply({ view })}>
    <FilterSelect ui={ui} label={t('Tool')} name="tool" values={seen.tool} text={(value) => value} />
    <FilterSelect ui={ui} label={t('Who')} name="principal" values={seen.principal} text={principalName} />
    <FilterSelect ui={ui} label={t('Source')} name="source" values={view === 'gaps' ? ['native', 'browser'] : activitySources} />
    <FilterSelect ui={ui} label={t('Risk')} name="risk" values={activityRisks} />
    <FilterSelect ui={ui} label={t('Approval')} name="approval" values={activityApprovals} />
    <FilterSelect ui={ui} label={t('Outcome')} name="outcome" values={activityOutcomes} />
    <div className="difm-activity-actions">
      <button className="difm-button is-primary" type="submit" aria-label={t('Apply filters')} title={t('Apply filters')}>
        <Glyph name="filter-3-line" size={16} />
      </button>
      <button className="difm-button" type="reset" aria-label={t('Clear filters')} title={t('Clear filters')}>
        <Glyph name="filter-off-line" size={16} />
      </button>
    </div>
  </form>;
}

function useActivity({ bridge, view }: { bridge: ActivityBridge; view: ActivityQuery['view'] }) {
  const [query, setQuery] = useState<ActivityQuery>({ view });
  const [trail, setTrail] = useState<number[]>([]);
  const [revision, setRevision] = useState(0);
  const [result, setResult] = useState<Awaited<ReturnType<ActivityBridge['list']>>>();
  const [error, setError] = useState(false);
  const [seen, setSeen] = useState<Seen>({ tool: [], principal: [] });
  const before = trail.at(-1);
  useEffect(() => {
    let current = true;
    setResult(undefined);
    setError(false);
    void bridge.list({ ...query, ...(before === undefined ? {} : { before }) }).then(
      (value) => {
        if (!current) return;
        setResult(value);
        setSeen((known) => withSeen(known, value.rows));
      },
      () => { if (current) setError(true); },
    );
    return () => { current = false; };
  }, [bridge, query, before, revision]);
  return { result, seen, error, previous: trail.length > 0,
    apply: (value: ActivityQuery) => { setTrail([]); setQuery(value); },
    newer: () => setTrail((pages) => pages.slice(0, -1)),
    older: (cursor: number) => setTrail((pages) => [...pages, cursor]),
    refresh: () => { setTrail([]); setRevision((value) => value + 1); },
  };
}

function StartupWarning({ result, t }: {
  result: Awaited<ReturnType<ActivityBridge['list']>> | undefined; t: ReturnType<AdminUi['useT']>;
}) {
  if (!result?.unavailable?.length) return null;
  return <div role="alert">
    <strong>{t('Some assistant tools were unavailable at startup.')}</strong>
    <ul>{result.unavailable.map(({ id, source, reason }) => <li key={id}><code>{id}</code> ({source}) — {reason}</li>)}</ul>
  </div>;
}

function ActivityList({ ui, bridge, view, useActivityState = useActivity }: { bridge: ActivityBridge; view: ActivityQuery['view']; useActivityState?: typeof useActivity } & { ui: AdminUi }) {
  const { useT, Disclosure, IconButton } = ui;
  const t = useT();
  const { result, seen, error, previous, apply, newer, older, refresh } = useActivityState({ bridge, view });
  return <>
    <Disclosure label={t('Filters')} className="difm-activity-disclosure"><ActivityFilters ui={ui} view={view} seen={seen} apply={apply} /></Disclosure>
    <div className="difm-activity-actions">
      <IconButton className="difm-button" label={t('Refresh')} icon="refresh-line" onClick={refresh} />
      <IconButton className="difm-button" label={t('Newer')} icon="arrow-left-s-line" disabled={!previous || !result} onClick={newer} />
      <IconButton className="difm-button" label={t('Older')} icon="arrow-right-s-line" disabled={result?.next === undefined}
        onClick={() => { if (result?.next) older(result.next); }} />
    </div>
    <StartupWarning result={result} t={t} />
    {error && <p role="alert">{t('Could not load activity. Refresh to try again.')}</p>}
    {!error && !result && <p role="status">{t('Loading activity…')}</p>}
    {result && (result.rows.length ? <ActivityTable ui={ui} rows={result.rows} labels={labels} />
      : <p role="status">{view === 'gaps' ? t('No matching tool gaps.') : t('No matching attempts.')}</p>)}
  </>;
}

export function Activity({ ui, activity: bridge, audit }: { activity?: ActivityBridge; audit?: import('react').ReactNode } & { ui: AdminUi }) {
  const { useT, PageHeading, EmptyState, TabBar, TabPanel, usePageTab } = ui;
  const t = useT();
  const { tab, onTabChange } = usePageTab({ route: 'activity', ids: sectionsFor('activity'), fallback: 'attempts' });
  const view = tab as ActivityQuery['view'];
  const group = useId();
  return <div className="difm-activity">
    <PageHeading title={t('Activity')} description={t('Review assistant tool attempts and browser or native tool use.')} />
    {bridge ? <>
      <TabBar tabs={[{ id: 'attempts', label: t('Attempts') }, { id: 'gaps', label: t('Tool gaps') }]} active={view}
        select={onTabChange} group={group} label={t('Activity view')} />
      <TabPanel group={group} active={view}>
        {view === 'attempts' && audit}
        <ActivityList ui={ui} key={view} bridge={bridge} view={view} />
      </TabPanel>
    </> : <EmptyState title={t('Activity is unavailable.')} />}
  </div>;
}
