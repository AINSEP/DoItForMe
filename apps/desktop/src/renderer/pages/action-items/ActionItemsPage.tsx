import { useI18n, useT } from '@jini-ai/ui';
import { Glyph } from '../../components/ShellChrome.tsx';
import { useEffect, useState } from 'react';
import type { ActionCandidate, NotesBridge } from '../../../contracts/notes.ts';
import { EmptyState, PageHeading } from '../PageLayout.tsx';
import { linkHref, notesError, useNotesRead, usePageHash } from '../notes/shared.ts';
import './action-items.css';

function Candidate({ item, busy, decide }: {
  item: ActionCandidate; busy: boolean; decide(input: { id: string; approve: boolean }): void;
}) {
  const { t, locale } = useI18n();
  const due = item.dueDate && new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeZone: 'UTC' }).format(new Date(item.dueDate));
  return <li id={`action-item-${item.id}`} className="difm-card difm-action-item" tabIndex={-1}>
    <h2>{item.title}</h2>
    <dl className="difm-card-details"><div><dt>{t('Owner')}</dt><dd>{item.owner ?? t('Unresolved')}</dd></div>
      <div><dt>{t('Due date')}</dt><dd>{item.dueDate ? <time dateTime={item.dueDate}>{due}</time> : t('Unresolved')}</dd></div>
      <div><dt>{t('Source')}</dt><dd><a href={linkHref(item.source)}>{item.sourceTitle}</a> · {item.location}</dd></div></dl>
    <blockquote>{item.quote}</blockquote>
    <div className="difm-page-actions">
      <button type="button" className="difm-button is-tonal" disabled={busy}
        onClick={() => decide({ id: item.id, approve: true })}><Glyph name="check-line" />{t('Approve and create To-do')}</button>
      <button type="button" className="difm-button" disabled={busy} onClick={() => decide({ id: item.id, approve: false })}>{t('Dismiss')}</button>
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
  const t = useT();
  const result = useNotesRead({ bridge, read: bridge.listReview });
  const { busy, error, last, decide } = useDecisions({ bridge });
  return <>
    {last && <p role="status">{last.taskId ? <>{t('To-do created.')} <a href={linkHref({ kind: 'task', id: last.taskId })}>{t('Open task')}</a></> : t('Proposal dismissed.')}</p>}
    {error && <p role="alert">{t(error)}</p>}
    {result?.error ? <p role="alert">{t(result.error)}</p>
      : <CandidateList items={result?.value} busy={busy} decide={(input) => void decide(input)} />}
  </>;
}

function CandidateList({ items, busy, decide }: {
  items?: ActionCandidate[]; busy: boolean; decide(input: { id: string; approve: boolean }): void;
}) {
  const t = useT();
  const hash = usePageHash();
  const id = new URLSearchParams(hash.split('?', 2)[1]).get('item');
  useEffect(() => {
    if (id && items?.some((item) => item.id === id)) document.getElementById(`action-item-${id}`)?.focus();
  }, [id, items]);
  if (!items) return <p role="status">{t('Loading action items…')}</p>;
  if (!items.length) return <EmptyState title={t('No action items to review')}
    hint={t('Copy a document reference from Library and ask the assistant to extract action items.')} />;
  return <ul className="difm-card-list">{items.map((item) => <Candidate key={item.id} item={item} busy={busy} decide={decide} />)}</ul>;
}

export default function ActionItemsPage({ bridge }: { bridge?: NotesBridge }) {
  const t = useT();
  if (!bridge) return <EmptyState title={t('Open Do It For Me in Electron to review action items')} />;
  return <div className="difm-page difm-action-page">
    <PageHeading title={t('Action Items')} actions={<a className="difm-button" href="#/agent-plugins">{t('Agent Plugins')}</a>} />
    <ActionReview bridge={bridge} />
  </div>;
}
