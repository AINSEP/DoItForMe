import type { SkillReviewActions } from '../ui-actions.ts';
import type { ExtensionUi } from '../ui.ts';
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import type { SkillHistory, SkillReview} from '@difm/contracts';
import { operationError } from '@difm/contracts';
import { skillDiff } from './skill-diff.ts';

type Request = Parameters<SkillReviewActions['run']>[0];
type Modal = { bridge: SkillReviewActions; close: () => void };

export function useSkillsQuery<T>({ bridge, request }: { bridge: SkillReviewActions; request: Request }) {
  const [state, setState] = useState<{ request: Request; value?: T; error?: string }>();
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let open = true;
    let sequence = 0;
    const load = () => {
      const requestNumber = ++sequence;
      void bridge.run<T>(request)
        .then((value) => { if (open && requestNumber === sequence) setState({ request, value }); })
        .catch((error: unknown) => { if (open && requestNumber === sequence) setState({ request, error: operationError({ error, fallback: 'The skill operation could not finish.' }) }); });
    };
    const unsubscribe = bridge.onChanged({ listener: load });
    load();
    return () => { open = false; unsubscribe(); };
  }, [bridge, request, attempt]);
  const retry = () => { setState(undefined); setAttempt((value) => value + 1); };
  return state && { ...state, current: state.request === request, retry };
}

function useSkillAction({ bridge }: Pick<Modal, 'bridge'>) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const apply = (request: Request, done: () => void) => {
    if (busy) return;
    setBusy(true);
    setError('');
    void bridge.run(request).then(done).catch((error: unknown) => setError(operationError({ error, fallback: 'The skill operation could not finish.' }))).finally(() => setBusy(false));
  };
  return { busy, error, apply };
}

function QueryFeedback({ ui, error, loading, retry }: { error?: string; loading: boolean; retry?: () => void } & { ui: ExtensionUi }) {
  const { useT } = ui;
  const t = useT();
  if (error) return <>
    <p role="alert">{t(error)}</p>
    <button className="difm-button" type="button" onClick={retry}>{t('Retry')}</button>
  </>;
  if (loading) return <p role="status">{t('Loading skill…')}</p>;
  return null;
}

function MarkdownDiff({ ui, review }: { review: SkillReview } & { ui: ExtensionUi }) {
  const { useT } = ui;
  const t = useT();
  const lines = useMemo(() => skillDiff(review), [review]);
  return <pre className="difm-skill-diff" aria-label={t('SKILL.md changes')} tabIndex={0}>
    {lines.map(({ type, text }, index) => <span key={index} data-change={type}>
      {type === 'add' ? '+ ' : type === 'remove' ? '− ' : '  '}{text}{'\n'}
    </span>)}
  </pre>;
}

function ReviewChange({ ui, review }: { review: SkillReview } & { ui: ExtensionUi }) {
  const t = ui.useT();
  return <>
    <p>{review.before === null ? t('New SKILL.md') : t('Changes to SKILL.md')}</p>
    <MarkdownDiff ui={ui} review={review} />
  </>;
}

export function SkillReviewDialog({ useSkillsQueryHook = useSkillsQuery, ui, useSkillActionHook = useSkillAction, id, bridge, close }: Modal & { id: string } & { ui: ExtensionUi; useSkillActionHook?: typeof useSkillAction } & { useSkillsQueryHook?: typeof useSkillsQuery }) {
  const { useT } = ui;
  const t = useT();
  const request = useMemo(() => ({ action: 'review' as const, id }), [id]);
  const state = useSkillsQueryHook<SkillReview>({ bridge, request });
  const { apply, busy, error } = useSkillActionHook({ bridge });
  const review = state?.value;
  return <ui.WorkspaceDialog title={review ? t('Review {name}', { name: review.name }) : t('Review skill proposal')} size="large" onClose={close} pending={busy}>
    <div className="difm-dialog-layout">
      <div className="difm-dialog-body">
        <QueryFeedback ui={ui} error={state?.error} loading={!state} retry={state?.retry} />
        {review && <ReviewChange ui={ui} review={review} />}
        {error && <p role="alert">{t(error)}</p>}
      </div>
      {review && <footer className="difm-dialog-footer">
        <button type="button" className="difm-button" disabled={busy} onClick={() => apply({ action: 'reject', id }, close)}>{t('Reject')}</button>
        <button type="button" className="difm-button is-primary" disabled={busy} onClick={() => apply({ action: 'accept', id }, close)}>{t('Accept')}</button>
      </footer>}
    </div>
  </ui.WorkspaceDialog>;
}

function VersionFields({ ui, history, selected, choose, busy }: {
  history: SkillHistory; selected: string; choose: (id: string) => void; busy: boolean;
} & { ui: ExtensionUi }) {
  const { useI18n } = ui;
  const { t, locale } = useI18n();
  const { skill, versions } = history;
  return <label>{t('Version')}<select value={selected || skill.versionId} disabled={busy} onChange={(event) => choose(event.target.value)}>
    {versions.map(({ id, version, createdAt, restoredFrom }) => <option key={id} value={id}>
      {[
        t('Version {version}', { version }),
        id === skill.versionId && t('Current'),
        restoredFrom && t('Rolled back from version {version}', { version: restoredFrom }),
        new Date(createdAt).toLocaleString(locale),
      ].filter(Boolean).join(' · ')}
    </option>)}
  </select></label>;
}

/** Saves a skill made from chat as a file a teammate can add. Plugin skills stay with their plugin. */
function ShareSkill({ ui, bridge, skillKey }: { ui: ExtensionUi; bridge: SkillReviewActions; skillKey: string }) {
  const t = ui.useT();
  const [state, setState] = useState<{ busy?: boolean; page?: string; error?: string }>({});
  const share = () => {
    setState({ busy: true });
    void bridge.run<{ page: string }>({ action: 'export', key: skillKey }).then(({ page }) => setState({ page }))
      .catch((error: unknown) => setState({ error: operationError({ error, fallback: 'The skill operation could not finish.' }) }));
  };
  if (!skillKey.startsWith('learned:')) return null;
  return <>
    <div className="difm-page-actions">
      <button type="button" className="difm-button" disabled={state.busy} onClick={share}>{t('Share as a file')}</button>
    </div>
    {state.page && <p role="status">{t('Saved to Library.')} <a href={state.page}>{t('Open the file')}</a></p>}
    {state.error && <p role="alert">{t(state.error)}</p>}
  </>;
}

function HistoryContent({ ui, history, selected, choose, action, close, current, share }: {
  history: SkillHistory; selected: string; choose: (id: string) => void; action: ReturnType<typeof useSkillAction>;
  close: () => void; current: boolean; share: ReactNode;
} & { ui: ExtensionUi }) {
  const { useI18n } = ui;
  const { t, locale } = useI18n();
  const { skill } = history;
  const { busy, apply } = action;
  const { key, archived, useCount, lastUsedAt, versionId: expectedVersionId } = skill;
  const canRollback = current && selected && selected !== expectedVersionId && !archived;
  const usage = `${useCount} ${t(useCount === 1 ? 'use' : 'uses')}`;
  return <>
    <p>{archived ? t('Archived') : t('Active')} · {usage}
      {lastUsedAt && t(' · Last used {v1}', { v1: new Date(lastUsedAt).toLocaleString(locale) })}</p>
    <VersionFields ui={ui} history={history} selected={selected} choose={choose} busy={busy} />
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
    {share}
  </>;
}

export function SkillHistoryDialog({ useSkillsQueryHook = useSkillsQuery, ui, useSkillActionHook = useSkillAction, skillKey, bridge, close }: Modal & { skillKey: string } & { ui: ExtensionUi; useSkillActionHook?: typeof useSkillAction } & { useSkillsQueryHook?: typeof useSkillsQuery }) {
  const [versionId, choose] = useState('');
  const request = useMemo(() => ({ action: 'history' as const, key: skillKey, versionId: versionId || undefined }), [skillKey, versionId]);
  const state = useSkillsQueryHook<SkillHistory>({ bridge, request });
  const action = useSkillActionHook({ bridge });
  const t = ui.useT();
  const title = state?.value ? t('{name} · Version history', { name: state.value.skill.name }) : t('Version history');
  return <ui.WorkspaceDialog title={title} size="large" onClose={close} pending={action.busy}>
    <div className="difm-dialog-body">
      <QueryFeedback ui={ui} error={state?.error} loading={!state} retry={state?.retry} />
      {state?.value && <HistoryContent ui={ui} history={state.value} selected={versionId} choose={choose} action={action}
        close={close} current={state.current} share={<ShareSkill ui={ui} bridge={bridge} skillKey={skillKey} />} />}
      {action.error && <p role="alert">{t(action.error)}</p>}
    </div>
  </ui.WorkspaceDialog>;
}
