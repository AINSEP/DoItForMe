import { useEffect, useState, type FormEvent } from 'react';
import { activityApprovals, activityOutcomes, activityRisks, activitySources, type ActivityBridge, type ActivityQuery, type ActivityRow } from '../../contracts/activity.ts';
import { EmptyState, PageHeading } from './PageLayout.tsx';
import './activity.css';

const labels: Record<string, string> = {
  command: 'Chat command', native: 'Native tool', browser: 'Browser UI', read: 'Read', write: 'Write',
  destructive: 'Destructive', credential: 'Credential', unclassified: 'Unclassified', 'not-required': 'Not required',
  required: 'Required', pending: 'Pending', approved: 'Approved', declined: 'Declined', expired: 'Expired',
  abandoned: 'Abandoned', unknown: 'Unknown', completed: 'Completed', 'partial-failure': 'Partial failure',
  failed: 'Failed', denied: 'Denied', invalid: 'Invalid input', 'unknown-tool': 'Unknown command',
  'timed-out': 'Timed out', cancelled: 'Cancelled',
};

function FilterSelect({ label, name, values }: { label: string; name: string; values: readonly string[] }) {
  return <label>{label}<select name={name} defaultValue="">
    <option value="">Any</option>
    {values.map((value) => <option key={value} value={value}>{labels[value]}</option>)}
  </select></label>;
}

function ActivityFilters({ view, apply }: { view: ActivityQuery['view']; apply: (query: ActivityQuery) => void }) {
  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const filters = Object.fromEntries([...new FormData(event.currentTarget)].filter(([, value]) => String(value).trim()));
    apply({ ...filters, view });
  };
  return <form className="difm-card difm-activity-filters" onSubmit={submit} onReset={() => apply({ view })}>
    <label>Tool<input name="tool" maxLength={120} /></label>
    <label>Principal<input name="principal" maxLength={120} /></label>
    <FilterSelect label="Source" name="source" values={view === 'gaps' ? ['native', 'browser'] : activitySources} />
    <FilterSelect label="Risk" name="risk" values={activityRisks} />
    <FilterSelect label="Approval" name="approval" values={activityApprovals} />
    <FilterSelect label="Outcome" name="outcome" values={activityOutcomes} />
    <div className="difm-activity-actions">
      <button className="difm-button is-primary" type="submit">Apply filters</button>
      <button className="difm-button" type="reset">Clear filters</button>
    </div>
  </form>;
}

function ActivityTable({ rows }: { rows: ActivityRow[] }) {
  return <div className="difm-card difm-task-table difm-activity-table"><table aria-label="Assistant activity">
    <thead><tr>{['Time', 'Tool', 'Principal', 'Agent and run', 'Source', 'Risk', 'Approval', 'Outcome', 'Duration', 'Input digest'].map((name) => <th key={name} scope="col">{name}</th>)}</tr></thead>
    <tbody>{rows.map((row) => <tr key={row.cursor}>
      <td><time dateTime={row.at}>{new Date(row.at).toLocaleString()}</time></td>
      <td>{row.tool}</td><td>{row.principal}</td>
      <td>{row.agent || '—'}<br /><code>{row.runId}</code></td>
      <td>{labels[row.source]}</td><td>{labels[row.risk]}</td>
      <td>{labels[row.approval]}</td><td>{labels[row.outcome]}</td>
      <td>{row.durationMs === null ? '—' : `${row.durationMs.toLocaleString()} ms`}</td>
      <td><code>{row.digest}</code></td>
    </tr>)}</tbody>
  </table></div>;
}

function useActivity({ bridge, view }: { bridge: ActivityBridge; view: ActivityQuery['view'] }) {
  const [query, setQuery] = useState<ActivityQuery>({ view });
  const [trail, setTrail] = useState<number[]>([]);
  const [revision, setRevision] = useState(0);
  const [result, setResult] = useState<Awaited<ReturnType<ActivityBridge['list']>>>();
  const [error, setError] = useState(false);
  const before = trail.at(-1);
  useEffect(() => {
    let current = true;
    setResult(undefined);
    setError(false);
    void bridge.list({ ...query, ...(before === undefined ? {} : { before }) }).then(
      (value) => { if (current) setResult(value); },
      () => { if (current) setError(true); },
    );
    return () => { current = false; };
  }, [bridge, query, before, revision]);
  return { result, error, previous: trail.length > 0,
    apply: (value: ActivityQuery) => { setTrail([]); setQuery(value); },
    newer: () => setTrail((pages) => pages.slice(0, -1)),
    older: (cursor: number) => setTrail((pages) => [...pages, cursor]),
    refresh: () => { setTrail([]); setRevision((value) => value + 1); },
  };
}

function ActivityList({ bridge, view }: { bridge: ActivityBridge; view: ActivityQuery['view'] }) {
  const { result, error, previous, apply, newer, older, refresh } = useActivity({ bridge, view });
  return <>
    <ActivityFilters view={view} apply={apply} />
    <div className="difm-activity-actions">
      <button className="difm-button" type="button" onClick={refresh}>Refresh</button>
      <button className="difm-button" type="button" disabled={!previous || !result} onClick={newer}>Newer</button>
      <button className="difm-button" type="button" disabled={result?.next === undefined} onClick={() => { if (result?.next) older(result.next); }}>Older</button>
    </div>
    {error && <p role="alert">Could not load activity. Refresh to try again.</p>}
    {!error && !result && <p role="status">Loading activity…</p>}
    {result && (result.rows.length ? <ActivityTable rows={result.rows} />
      : <p role="status">{view === 'gaps' ? 'No matching tool gaps.' : 'No matching attempts.'}</p>)}
  </>;
}

export function Activity({ activity: bridge }: { activity?: ActivityBridge }) {
  const [view, setView] = useState<ActivityQuery['view']>('attempts');
  return <div className="difm-activity">
    <PageHeading title="Activity" description="Review assistant tool attempts and browser or native tool use." />
    {bridge ? <>
      <div className="difm-activity-actions" role="group" aria-label="Activity view">
        <button className="difm-button" type="button" aria-pressed={view === 'attempts'} onClick={() => setView('attempts')}>Attempts</button>
        <button className="difm-button" type="button" aria-pressed={view === 'gaps'} onClick={() => setView('gaps')}>Tool gaps</button>
      </div>
      <ActivityList key={view} bridge={bridge} view={view} />
    </> : <EmptyState title="Activity is unavailable." />}
  </div>;
}
