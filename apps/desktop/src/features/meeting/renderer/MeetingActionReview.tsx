import { useI18n, useT } from '@jini-ai/ui';
import { useCallback, useEffect, useState } from 'react';
import { IconButton, Glyph } from '../../../renderer/shared/IconButton.tsx';
import { EmptyState } from '../../../renderer/shared/PageLayout.tsx';
import { linkHref, notesError, useNotesRead } from '../../../renderer/shared/notes.ts';
import { usePageHash } from '../../../renderer/shared/page-hash.ts';
import type { ActionCandidate, ActionReviewPage, ActionReviewView, NotesBridge } from '../../../contracts/notes.ts';

type Decide = (input: { id: string; approve: boolean }) => void;

const kindLabel = (kind: ActionCandidate['kind']) => kind === 'meeting-decision' ? 'Decision' : 'To-do';

function Evidence({ item }: { item: ActionCandidate }) {
  const t = useT();
  return <div className="difm-action-evidence">
    <p><a href={linkHref(item.source)}>{item.sourceTitle}</a></p>
    <blockquote><span>{t(item.location)}</span>{item.quote}</blockquote>
  </div>;
}

function Details({ item }: { item: ActionCandidate }) {
  const { t, locale } = useI18n();
  const due = item.dueDate && new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeZone: 'UTC' }).format(new Date(item.dueDate));
  return <dl className="difm-action-details">
    <div><dt>{t('Kind')}</dt><dd>{t(kindLabel(item.kind))}</dd></div>
    {item.kind === 'todo' && <>
      <div><dt>{t('Owner')}</dt><dd>{item.owner ?? t('Unresolved')}</dd></div>
      <div><dt>{t('Due date')}</dt><dd>{item.dueDate ? <time dateTime={item.dueDate}>{due}</time> : t('Unresolved')}</dd></div>
    </>}
  </dl>;
}

function Inspector({ item, busy, decide, tab, setTab }: {
  item: ActionCandidate; busy: boolean; decide: Decide; tab: ActionReviewView['view']; setTab: (view: ActionReviewView['view']) => void;
}) {
  const t = useT();
  return <aside className="difm-action-inspector" aria-label={t('Selected proposal')}>
    <header><h2>{item.title}</h2>
      <div className="difm-action-toolbar">
        <IconButton label={t(item.kind === 'meeting-decision' ? 'Approve and create Meeting Decision' : 'Approve and create To-do')}
          icon="check-line" className="difm-icon-button difm-action-approve" disabled={busy} onClick={() => decide({ id: item.id, approve: true })} />
        <IconButton label={t('Dismiss proposal')} icon="close-line" disabled={busy} onClick={() => decide({ id: item.id, approve: false })} />
      </div>
    </header>
    <div className="difm-action-tabs" role="group" aria-label={t('Proposal view')}>
      <button type="button" aria-pressed={tab === 'evidence'} onClick={() => setTab('evidence')}>{t('Evidence')}</button>
      <button type="button" aria-pressed={tab === 'details'} onClick={() => setTab('details')}>{t('Details')}</button>
    </div>
    {tab === 'evidence' ? <Evidence item={item} /> : <Details item={item} />}
  </aside>;
}

function QueueRows({ items, selected, select }: { items: ActionCandidate[]; selected?: string; select: (id: string) => void }) {
  const t = useT();
  return <ul className="difm-action-rows">
    {items.map(({ id, kind, title, location }) => <li key={id}>
      <button type="button" id={`action-item-${id}`} aria-pressed={id === selected} onClick={() => select(id)}>
        <span className="difm-action-kind" data-kind={kind}><Glyph name={kind === 'meeting-decision' ? 'checkbox-circle-line' : 'list-check'} size={16} /><span className="difm-action-kind-label">{t(kindLabel(kind))}</span></span>
        <span className="difm-action-title" title={title}>{title}</span>
        <span className="difm-action-location">{t(location)}</span>
      </button>
    </li>)}
  </ul>;
}

function useReviewDecision(bridge: NotesBridge) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const [last, setLast] = useState<{ taskId: string | null; kind: ActionCandidate['kind'] }>();
  const decide = async (input: { id: string; approve: boolean }, kind: ActionCandidate['kind']) => {
    setBusy(true);
    setError(undefined);
    try { setLast({ ...await bridge.decide(input), kind }); }
    catch (error) { setError(notesError({ error })); }
    finally { setBusy(false); }
  };
  return { busy, error, last, decide };
}

function queueRoute(hash: string) {
  const params = new URLSearchParams(hash.split('?', 2)[1]);
  const id = params.get('item');
  const focus = id && /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/iu.test(id) ? id : undefined;
  const view = params.get('view') === 'details' ? 'details' : 'evidence';
  return { focus, view } as const;
}

function useDeepLinkFocus(id: string | undefined, offset: number | undefined) {
  useEffect(() => {
    if (id && offset === undefined) document.getElementById(`action-item-${id}`)?.focus();
  }, [id, offset]);
}

function useQueue(bridge: NotesBridge) {
  const { focus, view } = queueRoute(usePageHash());
  const [offset, changePage] = useState<number>();
  const [inspectError, setInspectError] = useState<string>();
  const read = useCallback(() => bridge.listReview(offset === undefined ? { focus } : { offset }), [bridge, focus, offset]);
  const result = useNotesRead({ bridge, read });
  const page = result?.value;
  const item = page?.items.find(({ id }) => id === focus) ?? page?.items[0];
  const locator = item?.id === focus ? focus : undefined;
  useDeepLinkFocus(locator, offset);
  return {
    page, item, view, loading: !result, failure: result?.error ?? inspectError, changePage,
    inspect: (input: ActionReviewView) => {
      setInspectError(undefined);
      void bridge.inspectReview(input).catch((error: unknown) => setInspectError(notesError({ error })));
    },
  };
}

function Queue({ page, selected, select, changePage, busy }: {
  page: ActionReviewPage; selected: string; select: (id: string) => void; changePage: (offset: number) => void; busy: boolean;
}) {
  const { t, locale } = useI18n();
  const number = (value: number) => value.toLocaleString(locale);
  const end = page.offset + page.items.length;
  return <section aria-label={t('Pending proposals')} className="difm-action-queue">
    <div className="difm-action-queue-head">
      <span>{t('{first}–{last} of {total}', { first: number(page.offset + 1), last: number(end), total: number(page.total) })}</span>
      <div className="difm-action-toolbar">
        <IconButton label={t('Previous proposals')} icon="arrow-left-s-line" disabled={busy || page.offset === 0}
          onClick={() => changePage(page.offset - 1)} />
        <IconButton label={t('Next proposals')} icon="arrow-right-s-line" disabled={busy || end >= page.total}
          onClick={() => changePage(end)} />
      </div>
    </div>
    <QueueRows items={page.items} selected={selected} select={select} />
  </section>;
}

function ReviewFeedback({ last, error, failure, loading }: Pick<ReturnType<typeof useReviewDecision>, 'last' | 'error'> & {
  failure?: string; loading: boolean;
}) {
  const t = useT();
  return <>
    {last && <p role="status">{last.taskId
      ? <>{t(last.kind === 'meeting-decision' ? 'Meeting decision created.' : 'To-do created.')} <a href={linkHref({ kind: 'task', id: last.taskId })}>{t('Open task')}</a></>
      : t('Proposal dismissed.')}</p>}
    {(error || failure) && <p role="alert">{t(error ?? failure ?? '')}</p>}
    {loading && <p role="status">{t('Loading action items…')}</p>}
  </>;
}

export function MeetingActionReview({ bridge }: { bridge: NotesBridge }) {
  const t = useT();
  const { page, item, view, loading, failure, changePage, inspect } = useQueue(bridge);
  const { busy, error, last, decide } = useReviewDecision(bridge);
  return <>
    <ReviewFeedback last={last} loading={loading} failure={failure} error={error} />
    {page && !page.items.length && <EmptyState title={t('No action items to review')}
      hint={t('Ask the assistant to extract decisions and to-dos from a meeting transcript or document.')} />}
    {page && item && <div className="difm-action-workspace">
      <Queue page={page} selected={item.id} select={(id) => inspect({ id, view: 'evidence' })} changePage={changePage} busy={busy} />
      <Inspector item={item} tab={view} setTab={(view) => inspect({ id: item.id, view })} busy={busy} decide={(input) => void decide(input, item.kind)} />
    </div>}
  </>;
}
