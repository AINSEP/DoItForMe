import { useT } from '@jini-ai/ui';
import { useEffect, useMemo, useState } from 'react';
import type { SkillHistory, SkillReview, SkillsBridge } from '../../../contracts/skills.ts';
import { WorkspaceDialog } from '../../components/WorkspaceDialog.tsx';
import { skillDiff } from './skill-diff.ts';

type Request = Parameters<SkillsBridge['request']>[0];
type Modal = { bridge: SkillsBridge; close: () => void };

export function useSkillsQuery<T>({ bridge, request }: { bridge: SkillsBridge; request: Request }) {
  const [state, setState] = useState<{ request: Request; value?: T; error?: string }>();
  useEffect(() => {
    let open = true;
    let sequence = 0;
    const load = () => {
      const requestNumber = ++sequence;
      void bridge.request<T>(request)
        .then((value) => { if (open && requestNumber === sequence) setState({ request, value }); })
        .catch((error: unknown) => { if (open && requestNumber === sequence) setState({ request, error: message(error) }); });
    };
    const unsubscribe = bridge.onChanged({ listener: load });
    load();
    return () => { open = false; unsubscribe(); };
  }, [bridge, request]);
  return state && { ...state, current: state.request === request };
}

function message(error: unknown) {
  return error instanceof Error ? error.message : 'The skill operation could not finish.';
}

function useSkillAction({ bridge }: Pick<Modal, 'bridge'>) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const apply = (request: Request, done: () => void) => {
    if (busy) return;
    setBusy(true);
    setError('');
    void bridge.request(request).then(done).catch((error: unknown) => setError(message(error))).finally(() => setBusy(false));
  };
  return { busy, error, apply };
}

function QueryFeedback({ error, loading }: { error?: string; loading: boolean }) {
  const t = useT();
  if (error) return <p role="alert">{error}</p>;
  if (loading) return <p role="status">{t('Loading skill…')}</p>;
  return null;
}

function MarkdownDiff({ review }: { review: SkillReview }) {
  const t = useT();
  const lines = useMemo(() => skillDiff(review), [review]);
  return <pre className="difm-skill-diff" aria-label={t('SKILL.md changes')} tabIndex={0}>
    {lines.map(({ type, text }, index) => <span key={index} data-change={type}>
      {type === 'add' ? '+ ' : type === 'remove' ? '− ' : '  '}{text}{'\n'}
    </span>)}
  </pre>;
}

export function SkillReviewDialog({ id, bridge, close }: Modal & { id: string }) {
  const t = useT();
  const request = useMemo(() => ({ action: 'review' as const, id }), [id]);
  const state = useSkillsQuery<SkillReview>({ bridge, request });
  const { apply, busy, error } = useSkillAction({ bridge });
  const review = state?.value;
  return <WorkspaceDialog title={review ? t('Review {name}', { name: review.name }) : t('Review skill proposal')} size="large" onClose={close} pending={busy}>
    <QueryFeedback error={state?.error} loading={!state} />
    {review && <>
      <p>{review.before === null ? t('New SKILL.md') : t('Changes to SKILL.md')}</p>
      <MarkdownDiff review={review} />
      <div className="difm-page-actions">
        <button type="button" className="difm-button" disabled={busy} onClick={() => apply({ action: 'reject', id }, close)}>{t('Reject')}</button>
        <button type="button" className="difm-button is-primary" disabled={busy} onClick={() => apply({ action: 'accept', id }, close)}>{t('Accept')}</button>
      </div>
    </>}
    {error && <p role="alert">{error}</p>}
  </WorkspaceDialog>;
}

function VersionFields({ history, selected, choose, busy }: {
  history: SkillHistory; selected: string; choose: (id: string) => void; busy: boolean;
}) {
  const t = useT();
  const { skill, versions } = history;
  return <label>{t('Version')}<select value={selected || skill.versionId} disabled={busy} onChange={(event) => choose(event.target.value)}>
    {versions.map(({ id, version, createdAt, restoredFrom }) => <option key={id} value={id}>
      {[
        `Version ${version}`,
        id === skill.versionId && 'Current',
        restoredFrom && `Rolled back from version ${restoredFrom}`,
        new Date(createdAt).toLocaleString(),
      ].filter(Boolean).join(' · ')}
    </option>)}
  </select></label>;
}

function HistoryContent({ history, selected, choose, action, close, current }: {
  history: SkillHistory; selected: string; choose: (id: string) => void; action: ReturnType<typeof useSkillAction>;
  close: () => void; current: boolean;
}) {
  const t = useT();
  const { skill } = history;
  const { busy, apply } = action;
  const { key, archived, useCount, lastUsedAt, versionId: expectedVersionId } = skill;
  const canRollback = current && selected && selected !== expectedVersionId && !archived;
  const usage = `${useCount} ${useCount === 1 ? 'use' : 'uses'}`;
  return <>
    <p>{archived ? t('Archived') : t('Active')} · {usage}
      {lastUsedAt && t(' · Last used {v1}', { v1: new Date(lastUsedAt).toLocaleString() })}</p>
    <VersionFields history={history} selected={selected} choose={choose} busy={busy} />
    {current ? <pre className="difm-skill-diff" aria-label={t('SKILL.md')} tabIndex={0}>{history.content}</pre>
      : <p role="status">{t('Loading version…')}</p>}
    <div className="difm-page-actions">
      {canRollback && <button type="button" className="difm-button is-primary" disabled={busy}
        onClick={() => apply({ action: 'rollback', key, versionId: selected, expectedVersionId }, () => choose(''))}>{t('Roll back to this version')}</button>}
      <button type="button" className="difm-button" disabled={busy}
        onClick={() => apply({ action: archived ? 'restore' : 'archive', key, expectedVersionId }, close)}>
        {archived ? t('Restore') : t('Archive')}
      </button>
    </div>
  </>;
}

export function SkillHistoryDialog({ skillKey, bridge, close }: Modal & { skillKey: string }) {
  const [versionId, choose] = useState('');
  const request = useMemo(() => ({ action: 'history' as const, key: skillKey, versionId: versionId || undefined }), [skillKey, versionId]);
  const state = useSkillsQuery<SkillHistory>({ bridge, request });
  const action = useSkillAction({ bridge });
  const title = state?.value ? `${state.value.skill.name} · Version history` : 'Version history';
  return <WorkspaceDialog title={title} size="large" onClose={close} pending={action.busy}>
    <QueryFeedback error={state?.error} loading={!state} />
    {state?.value && <HistoryContent history={state.value} selected={versionId} choose={choose} action={action}
      close={close} current={state.current} />}
    {action.error && <p role="alert">{action.error}</p>}
  </WorkspaceDialog>;
}
