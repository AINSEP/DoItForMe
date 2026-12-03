import { QueuePagination } from '../../../features/tasks-run/renderer/index.ts';
import { useFormats } from '../../i18n/index.ts';
import { actionItemRoute } from '../../../features/tasks-run/contracts/index.ts';
import { z } from 'zod';
import { useI18n, useT } from '@jini-ai/ui';
import { Glyph } from '../../components/ShellChrome.tsx';
import { useCallback, useEffect, useState } from 'react';
import type { ActionCandidate, NotesBridge } from '../../../contracts/notes.ts';
import { EmptyState, PageHeading } from '../PageLayout.tsx';
import { linkHref, notesError, useNotesRead, usePageHash } from '../notes/shared.ts';
import './action-items.css';

function Candidate({ item, busy, decide }: {
  item: ActionCandidate; busy: boolean; decide(input: { id: string; approve: boolean }): void;
}) {
  const { t, locale } = useI18n();
  const due = item.dueDate && new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeZone: 'UTC' }).format(new Date(item.dueDate));
  return <article id={`action-item-${item.id}`} className="difm-card difm-action-item" tabIndex={-1}>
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
  </article>;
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

function useReviewQueue(bridge: NotesBridge) {
  const hash = usePageHash();
  const selected = z.uuid().safeParse(new URLSearchParams(hash.split('?', 2)[1]).get('item')).data;
  const [pages, setPages] = useState<number[]>([]);
  const before = pages.at(-1);
  const list = useCallback(() => bridge.listReview({ before }), [bridge, before]);
  const readSelected = useCallback(() => selected ? bridge.listReview({ id: selected }) : Promise.resolve({ items: [] }), [bridge, selected]);
  const result = useNotesRead({ bridge, read: list });
  const focused = useNotesRead({ bridge, read: readSelected });
  const item = focused?.value?.items[0];
  const itemId = item?.id;
  useEffect(() => {
    if (itemId) document.getElementById(`action-item-${itemId}`)?.focus();
  }, [itemId]);
  return { result, focused, item, selected, pages, setPages };
}

function ActionQueue({ queue }: { queue: ReturnType<typeof useReviewQueue> }) {
  const { t, number } = useFormats();
  const { result, pages, selected, setPages } = queue;
  const page = result?.value;
  if (!result) return <p role="status">{t('Loading action items…')}</p>;
  if (!page) return null;
  if (!page.items.length && !pages.length) return <EmptyState title={t('No action items to review')}
    hint={t('Copy a document reference from Library and ask the assistant to extract action items.')} />;
  return <div>
    <QueuePagination label={t('Page {page}', { page: number(pages.length + 1) })}
      previous={pages.length > 0} next={page.next !== undefined}
      onPrevious={() => setPages(pages.slice(0, -1))}
      onNext={() => { if (page.next !== undefined) setPages([...pages, page.next]); }} />
    <ul className="difm-card difm-action-queue">{page.items.map((entry) =>
      <li key={entry.id}><a href={entry.href} title={entry.title} aria-current={entry.id === selected ? 'true' : undefined}>{entry.title}</a>
        <small>{entry.owner ?? t('Unresolved')}</small>
      </li>)}</ul>

  </div>;
}

function ReviewOutcome({ last }: Pick<ReturnType<typeof useDecisions>, 'last'>) {
  const t = useT();
  if (!last) return null;
  if (!last.taskId) return <p role="status">{t('Proposal dismissed.')}</p>;
  return <p role="status">{t('To-do created.')} <a href={linkHref({ kind: 'task', id: last.taskId })}>{t('Open task')}</a></p>;
}

function reviewError(queue: ReturnType<typeof useReviewQueue>, outcome: ReturnType<typeof useDecisions>) {
  const { result, focused, item, selected } = queue;
  const missing = [selected, focused?.value, !item, !outcome.last].every(Boolean);
  return result?.error || outcome.error || focused?.error || (missing ? 'This proposal is no longer pending.' : '');
}

function ActionReview({ bridge }: { bridge: NotesBridge }) {
  const t = useT();
  const queue = useReviewQueue(bridge);
  const { item } = queue;
  const outcome = useDecisions({ bridge });
  const error = reviewError(queue, outcome);
  return <>
    <ReviewOutcome last={outcome.last} />
    {error && <p role="alert">{t(error)}</p>}
    <div className="difm-action-review" data-detail={Boolean(item)}>
      <ActionQueue queue={queue} />
      {item && <section className="difm-action-selection"><a className="difm-button" href={actionItemRoute}>{t('Close review')}</a>
        <Candidate item={item} busy={outcome.busy} decide={(input) => void outcome.decide(input)} />
      </section>}
    </div>
  </>;
}

export default function ActionItemsPage({ bridge }: { bridge?: NotesBridge }) {
  const t = useT();
  if (!bridge) return <EmptyState title={t('Open Do It For Me in Electron to review action items')} />;
  return <div className="difm-page difm-action-page">
    <PageHeading title={t('Action Items')} actions={<a className="difm-icon-button" href="#/agent-plugins"
      aria-label={t('Agent Plugins')} title={t('Agent Plugins')}><Glyph name="plug-line" size={17} /></a>} />
    <ActionReview bridge={bridge} />
  </div>;
}
