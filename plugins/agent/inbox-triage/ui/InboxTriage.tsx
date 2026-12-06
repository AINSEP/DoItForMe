import { useCallback, useState } from 'react';
import { TabBar } from '@jini-ai/ui/tab-strip';
import manifest from '../plugin.json';
import { usePluginText } from '../../../../apps/desktop/src/renderer/i18n/plugin-text.ts';
import { priority, triageTab, triagePageSize, type CardSummary, type TriageCard, type TriageLocation } from '../../../../apps/desktop/src/contracts/inbox-triage.ts';
import type { TasksBridge } from '../../../../apps/desktop/src/contracts/tasks.ts';
import { invoke, readBridge } from '../../../../apps/desktop/src/renderer/bridge.ts';
import { Glyph, IconButton } from '../../../../apps/desktop/src/renderer/components/ShellChrome.tsx';
import { useFormats } from '../../../../apps/desktop/src/renderer/i18n/index.ts';
import { EmptyState } from '../../../../apps/desktop/src/renderer/pages/PageLayout.tsx';
import { useTaskAction, useTaskQuery } from '../../../../apps/desktop/src/renderer/pages/tasks/task-query.ts';
import './inbox-triage.css';

const useText = () => usePluginText(manifest.extensions.difm.i18n);
type QueueLocation = Exclude<TriageLocation, { id: string }>;
type CardLocation = Extract<TriageLocation, { id: string }>;
type Ports = { tasks: TasksBridge };

export async function openEmail(location: TriageLocation) {
  const { href } = await invoke('triage.open', location);
  window.location.hash = href;
}
const priorities = { urgent: 'Urgent', 'follow-up': 'Follow-up', normal: 'Normal priority', low: 'Low priority' };
const tabs = { draft: 'Reply draft', 'follow-ups': 'Follow-ups', source: 'Source' };

function CardBadges({ card }: { card: CardSummary }) {
  const t = useText();
  return <span className="difm-inbox-badges">
    <span className="difm-task-status" data-priority={card.priority}>{t(priorities[card.priority])}</span>
    {card.status === 'done' && <span className="difm-task-status">{t('Approved')}</span>}
    {card.status === 'skipped' && <span className="difm-task-status">{t('Dismissed')}</span>}
  </span>;
}

function SourceMetadata({ card }: { card: CardSummary }) {
  const t = useText();
  const { date } = useFormats();
  return <p className="difm-inbox-meta">
    <span>{card.source.from || t('Unknown sender')}</span>
    <span>{card.source.account.provider === 'gmail' ? t('Gmail') : t('IMAP')}</span>
    <time dateTime={card.source.receivedAt}>{date(new Date(card.source.receivedAt), { dateStyle: 'medium', timeStyle: 'short' })}</time>
  </p>;
}

function QueueCards({ cards, onOpen }: { cards: CardSummary[]; onOpen: (card: CardSummary, source?: boolean) => void }) {
  const t = useText();
  return <ol className="difm-inbox-cards">{cards.map((card) => <li className="difm-card difm-inbox-row" key={card.id}>
    <div>
      <button className="difm-task-name" type="button" onClick={() => onOpen(card)}>{card.title === '(No subject)' ? t('(No subject)') : card.title}</button>
      <SourceMetadata card={card} />
    </div>
    <div className="difm-inbox-row-actions">
      <CardBadges card={card} />
      <IconButton icon="mail-open-line" label={t('View source email')} onClick={() => onOpen(card, true)} />
    </div>
  </li>)}</ol>;
}

function QueueEntries({ tasks, location }: Ports & { location: QueueLocation }) {
  const t = useText();
  const { state = 'pending', offset = 0 } = location;
  const action = useTaskAction();
  const read = useCallback(() => invoke('triage.list', { state, offset }), [state, offset]);
  const { data, error } = useTaskQuery({ bridge: tasks, read });
  const onOpen = (card: CardSummary, source?: boolean) =>
    action.run({ work: () => openEmail({ id: card.id, tab: source ? 'source' : 'draft' }) });
  const goTo = (next: number) => action.run({ work: () => openEmail({ state, offset: next }) });
  if (error) return <p role="alert">{t(error)}</p>;
  if (!data) return <p role="status">{t('Loading email queue…')}</p>;
  return <>
    {action.error && <p role="alert">{t(action.error)}</p>}
    {data.cards.length ? <QueueCards cards={data.cards} onOpen={onOpen} /> :
      <EmptyState title={t(state === 'reviewed' ? 'No reviewed email' : 'No email waiting for review')} />}
    {(offset > 0 || data.nextOffset !== null) && <div className="difm-page-actions">
      {offset > 0 && <button type="button" className="difm-button" onClick={() => goTo(Math.max(0, offset - triagePageSize))}>{t('Previous page')}</button>}
      {data.nextOffset !== null && <button type="button" className="difm-button" onClick={() => goTo(data.nextOffset ?? 0)}>{t('Next page')}</button>}
    </div>}
  </>;
}

type TaskAction = ReturnType<typeof useTaskAction>;

function QueueToolbar({ enabled, busy, run, refresh }: { enabled: boolean; refresh: () => void } & Pick<TaskAction, 'busy' | 'run'>) {
  const t = useText();
  const { apiKeys, commands } = readBridge({ win: window }) ?? {};
  return <div className="difm-inbox-heading">
    <h2 id="inbox-email-heading">{t('Morning email queue')}</h2>
    <div className="difm-page-actions">
      {enabled && <IconButton icon="refresh-line" label={t('Refresh email queue')} disabled={busy} onClick={refresh} />}
      {apiKeys && <IconButton icon="settings-3-line" label={t('Mail connections')} onClick={() =>
        run({ work: () => apiKeys.open() })} />}
      {commands && <IconButton icon="calendar-event-line" label={t('Open schedules')} onClick={() =>
        run({ work: async () => { await commands.navigate({ page: 'schedules' }); } })} />}
    </div>
  </div>;
}

function QueueContent({ tasks, location, enabled, run }: Ports & { location: QueueLocation; enabled: boolean; run: TaskAction['run'] }) {
  const t = useText();
  const { commands } = readBridge({ win: window }) ?? {};
  const reviewed = location.state === 'reviewed';
  if (!enabled) return <EmptyState title={t('Enable Inbox Triage to start reviewing email')} action={commands &&
    <button type="button" className="difm-button" onClick={() => run({ work: async () => {
      await commands.navigate({ page: 'agent-plugins' });
    } })}>{t('Open Agent Plugins')}</button>} />;
  return <>
    <div className="difm-page-actions" role="group" aria-label={t('Email queue view')}>
      <button type="button" className="difm-button" aria-pressed={!reviewed} onClick={() =>
        run({ work: () => openEmail({ state: 'pending' }) })}>{t('Needs review')}</button>
      <button type="button" className="difm-button" aria-pressed={reviewed} onClick={() =>
        run({ work: () => openEmail({ state: 'reviewed' }) })}>{t('Reviewed')}</button>
    </div>
    <QueueEntries tasks={tasks} location={location} />
  </>;
}

export function InboxTriageQueue({ tasks, location }: Ports & { location: QueueLocation }) {
  const t = useText();
  const [notice, setNotice] = useState('');
  const { run, error, busy } = useTaskAction();
  const read = useCallback(() => invoke('triage.context', {}), []);
  const { data, error: loadError } = useTaskQuery({ bridge: tasks, read });
  const refresh = () => run({ work: async () => {
    setNotice(t('Checking mail…'));
    const result = await invoke('triage.refresh', {});
    if (result.setupNeeded.length || result.failed) {
      setNotice(t('{count} email cards added. Check your mailbox connections.', { count: result.created }));
    } else if (!result.accounts) setNotice(t('Connect Gmail or IMAP in Mail connections.'));
    else setNotice(t('{count} new email cards added.', { count: result.created }));
  } });
  const failure = error || loadError;
  return <section className="difm-inbox-queue" aria-labelledby="inbox-email-heading">
    <QueueToolbar enabled={data?.enabled === true} {...{ run, busy, refresh }} />
    {failure ? <p role="alert">{t(failure)}</p> : notice && <p className="difm-inbox-feedback difm-task-status" role="status">{notice}</p>}
    {data && <QueueContent enabled={data.enabled} {...{ tasks, location, run }} />}
  </section>;
}

function MessageSource({ card }: { card: CardSummary }) {
  const t = useText();
  const read = useCallback(() => invoke('triage.source', { id: card.id }), [card.id]);
  const { data, error } = useTaskQuery({ bridge: undefined, read });
  return <div className="difm-card difm-inbox-message">
    <h3>{t('Original email')}</h3>
    {error ? <p role="alert">{t(error)}</p> : !data ? <p role="status">{t('Loading source email…')}</p> :
      <><p className="difm-task-prose" dir="auto">{data.message.body || t('No plain-text excerpt is available.')}</p>
        {data.message.bodyTruncated && <small>{t('Showing a shortened excerpt.')}</small>}</>}
  </div>;
}

type ReviewState = ReturnType<typeof useReview>;

function useReview(card: TriageCard) {
  const { busy, error, run } = useTaskAction();
  const [draft, setDraft] = useState(card.draft);
  const [rank, setRank] = useState(card.priority);
  const [accepted, setAccepted] = useState(card.proposals.map((_, index) => index));
  const { id, revision } = card;
  const pending = card.status === 'waiting-on-you';
  const dirty = draft.trim() !== card.draft || rank !== card.priority;
  const save = () => run({ work: async () => { await invoke('triage.update', { id, revision, priority: rank, draft }); } });
  const review = (decision: 'approve' | 'dismiss') => run({ work: async () => {
    await invoke('triage.review', { id, revision, decision, accept: accepted });
  } });
  const openTab = (key: string) => run({ work: () => openEmail({ id, tab: triageTab.parse(key) }) });
  return { draft, setDraft, rank, setRank, accepted, setAccepted, pending, dirty, busy, error, save, review, openTab };
}

function DraftPanel({ state }: { state: ReviewState }) {
  const t = useText();
  if (!state.pending) return <p className="difm-task-prose" dir="auto">{state.draft || t('No reply draft')}</p>;
  return <form onSubmit={(event) => { event.preventDefault(); state.save(); }}>
    <label>{t('Priority')}<select value={state.rank} onChange={(event) => state.setRank(priority.parse(event.target.value))}>
      {priority.options.map((key) => <option key={key} value={key}>{t(priorities[key])}</option>)}
    </select></label>
    <label>{t('Local reply draft')}<textarea dir="auto" rows={7} maxLength={8000} value={state.draft}
      onChange={(event) => state.setDraft(event.target.value)} /></label>
    <button type="submit" className="difm-button" disabled={!state.dirty || state.busy}>{t('Save review edits')}</button>
  </form>;
}

function FollowUpsPanel({ proposals, state }: { proposals: TriageCard['proposals']; state: ReviewState }) {
  const t = useText();
  if (!proposals.length) return <p>{t('No proposed follow-ups')}</p>;
  const toggle = (index: number, checked: boolean) => {
    state.setAccepted(checked ? [...state.accepted, index] : state.accepted.filter((value) => value !== index));
  };
  return <ul className="difm-inbox-proposals">{proposals.map((item, index) => <li key={index}>
    <label>{state.pending && <input type="checkbox" checked={state.accepted.includes(index)}
      onChange={(event) => toggle(index, event.target.checked)} />}
      <span>{item.title} <small>{t(item.kind === 'follow-up' ? 'Follow-up' : 'To-do')}{item.dueDate ? ` · ${item.dueDate}` : ''}</small></span>
    </label>
  </li>)}</ul>;
}

function SourcePanel({ card }: { card: TriageCard }) {
  const t = useText();
  const { run, busy, error } = useTaskAction();
  const [notice, setNotice] = useState('');
  const open = () => run({ work: async () => {
    const result = await invoke('triage.openSource', { id: card.id });
    if (!result.launched) setNotice(t('Source link verified.'));
  } });
  return <>
    <p>{card.source.account.label}</p>
    {card.source.url && <button type="button" className="difm-button" disabled={busy} onClick={open}>
      <Glyph name="external-link-line" /> {t('Open in Gmail')}
    </button>}
    {error && <p role="alert">{t(error)}</p>}
    {notice && <p role="status">{notice}</p>}
  </>;
}

function ReviewDecisions({ state, tab }: { state: ReviewState; tab: keyof typeof tabs }) {
  const t = useText();
  if (!state.pending) return null;
  const disabled = state.dirty || state.busy;
  return <div className="difm-inbox-decisions">
    {state.dirty && tab !== 'draft' && <p>{t('Save your draft edits before reviewing.')}</p>}
    <div className="difm-page-actions">
      <button type="button" className="difm-button is-primary" disabled={disabled} onClick={() => state.review('approve')}>
        {t(state.accepted.length ? 'Approve and add To-dos' : 'Approve review')}
      </button>
      <button type="button" className="difm-button" disabled={disabled} onClick={() => state.review('dismiss')}>{t('Dismiss')}</button>
    </div>
  </div>;
}

function ReviewCard({ card, tab }: { card: TriageCard; tab: keyof typeof tabs }) {
  const t = useText();
  const state = useReview(card);
  return <>
    <div className="difm-inbox-heading">
      <div>
        <h2>{card.title === '(No subject)' ? t('(No subject)') : card.title}</h2>
        <SourceMetadata card={card} />
      </div>
      <CardBadges card={card} />
    </div>
    {state.error && <p role="alert">{t(state.error)}</p>}
    <div className="difm-inbox-detail">
      <MessageSource card={card} />
      <aside className="difm-card difm-inbox-review">
        <TabBar activeId={tab} ariaLabel={t('Email review details')} onChange={state.openTab}
          tabs={triageTab.options.map((id) => ({ id, label: t(tabs[id]) }))} />
        <div role="tabpanel" aria-label={t(tabs[tab])} tabIndex={0} className="difm-inbox-panel">
          {tab === 'draft' && <DraftPanel state={state} />}
          {tab === 'follow-ups' && <FollowUpsPanel proposals={card.proposals} state={state} />}
          {tab === 'source' && <SourcePanel card={card} />}
        </div>
        <ReviewDecisions state={state} tab={tab} />
      </aside>
    </div>
  </>;
}

export function InboxTriageDetails({ tasks, location }: Ports & { location: CardLocation }) {
  const t = useText();
  const { id, tab = 'draft' } = location;
  const back = useTaskAction();
  const read = useCallback(() => invoke('triage.get', { id }), [id]);
  const { data, error } = useTaskQuery({ bridge: tasks, read });
  return <section className="difm-page difm-task-page difm-inbox-detail-page">
    <div className="difm-page-actions"><button type="button" className="difm-button" onClick={() => back.run({ work: () => openEmail({ state: data && data.status !== 'waiting-on-you' ? 'reviewed' : 'pending' }) })}>
      <Glyph name="arrow-left-line" /> {t('Back to email queue')}
    </button></div>
    {back.error && <p role="alert">{t(back.error)}</p>}
    {error ? <p role="alert">{t(error)}</p> : data
      ? <ReviewCard key={data.id + ':' + data.revision} card={data} tab={tab} /> : <p role="status">{t('Loading email review…')}</p>}
  </section>;
}
