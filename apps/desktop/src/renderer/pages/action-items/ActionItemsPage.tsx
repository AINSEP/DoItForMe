import { useState } from 'react';
import type { ActionCandidate, NotesBridge } from '../../../contracts/notes.ts';
import { EmptyState, PageHeading } from '../PageLayout.tsx';
import { linkHref, notesError, useNotesRead } from '../notes/shared.ts';
import './action-items.css';

function Candidate({ item, busy, decide }: {
  item: ActionCandidate; busy: boolean; decide(input: { id: string; approve: boolean }): void;
}) {
  return <li className="difm-card difm-action-item">
    <h2>{item.title}</h2>
    <dl><div><dt>Owner</dt><dd>{item.owner ?? 'Unresolved'}</dd></div>
      <div><dt>Due date</dt><dd>{item.dueDate ? <time dateTime={item.dueDate}>{item.dueDate}</time> : 'Unresolved'}</dd></div>
      <div><dt>Source</dt><dd><a href={linkHref(item.source)}>{item.sourceTitle}</a> · {item.location}</dd></div></dl>
    <blockquote>{item.quote}</blockquote>
    <div className="difm-page-actions">
      <button type="button" className="difm-button is-primary" disabled={busy}
        onClick={() => decide({ id: item.id, approve: true })}>Approve and create To-do</button>
      <button type="button" className="difm-button" disabled={busy} onClick={() => decide({ id: item.id, approve: false })}>Dismiss</button>
    </div>
  </li>;
}

function useDecisions({ bridge }: { bridge: NotesBridge }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [last, setLast] = useState<{ taskId: string | null }>();
  const decide = async ({ id, approve }: { id: string; approve: boolean }) => {
    setBusy(true);
    setError('');
    try { setLast(await bridge.decide({ id, approve })); }
    catch (error) { setError(notesError({ error })); }
    finally { setBusy(false); }
  };
  return { busy, error, last, decide };
}

function ActionReview({ bridge }: { bridge: NotesBridge }) {
  const result = useNotesRead({ bridge, read: bridge.listReview });
  const { busy, error, last, decide } = useDecisions({ bridge });
  return <>
    {last && <p role="status">{last.taskId ? <>To-do created. <a href={linkHref({ kind: 'task', id: last.taskId })}>Open task</a></> : 'Proposal dismissed.'}</p>}
    {error && <p role="alert">{error}</p>}
    {result?.error ? <p role="alert">{result.error}</p>
      : <CandidateList items={result?.value} busy={busy} decide={(input) => void decide(input)} />}
  </>;
}

function CandidateList({ items, busy, decide }: {
  items?: ActionCandidate[]; busy: boolean; decide(input: { id: string; approve: boolean }): void;
}) {
  if (!items) return <p role="status">Loading action items…</p>;
  if (!items.length) return <EmptyState title="No action items to review"
    hint="Copy a document reference from Library and ask the assistant to extract action items." />;
  return <ul className="difm-action-list">{items.map((item) => <Candidate key={item.id} item={item} busy={busy} decide={decide} />)}</ul>;
}

export default function ActionItemsPage({ bridge }: { bridge?: NotesBridge }) {
  if (!bridge) return <EmptyState title="Open Do It For Me in Electron to review action items" />;
  return <div className="difm-page difm-action-page">
    <PageHeading title="Action Items" actions={<a className="difm-button" href="#/agent-plugins">Agent Plugins</a>} />
    <ActionReview bridge={bridge} />
  </div>;
}
