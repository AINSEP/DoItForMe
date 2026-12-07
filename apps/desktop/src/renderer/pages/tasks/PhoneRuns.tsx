import { QueuePagination } from '../../../features/tasks-run/renderer/index.ts';
import { useFormats } from '../../i18n/index.ts';
import { useT } from '@jini-ai/ui';
import { useCallback, useState } from 'react';
import { phoneQueueHash, phoneRunHash, type PhoneReview, type PhoneRunDetail, type PhoneRunsBridge, type PhoneRunSummary } from '../../../contracts/phone-runs.ts';
import { useTaskAction, useTaskQuery } from '../../shared/task-query.ts';

const labels = { running: 'Running', completed: 'Completed', failed: 'Failed', stopped: 'Stopped', interrupted: 'Interrupted' };

function runLabel({ waiting, status }: PhoneRunSummary) {
  return waiting ? 'Waiting for approval' : labels[status];
}

function PhoneQueueError({ error }: { error: string }) {
  const t = useT();
  return error ? <p role="alert">{t(error)}</p> : null;
}

type OpenPhoneRun = NonNullable<PhoneRunsBridge['open']>;

export function PhoneRunList({ bridge, openRun }: { bridge: PhoneRunsBridge; openRun: OpenPhoneRun }) {
  const { t, number } = useFormats();
  const open = useTaskAction();
  const [pages, setPages] = useState<number[]>([]);
  const before = pages.at(-1);
  const read = useCallback(() => bridge.list({ before }), [bridge, before]);
  const { data, error } = useTaskQuery({ bridge, read });
  const empty = data && !data.runs.length && !pages.length;
  return <section className="difm-card difm-task-section difm-phone-runs" aria-label={t('Phone runs')}>
    {empty && <p role="status">{t('No phone runs yet')}</p>}
    <PhoneQueueError error={error || open.error} />
    <QueuePagination label={t('Page {page}', { page: number(pages.length + 1) })}
      previous={pages.length > 0} next={data?.next !== undefined}
      onPrevious={() => setPages(pages.slice(0, -1))}
      onNext={() => { if (data?.next !== undefined) setPages([...pages, data.next]); }} />

    {data && <PhoneQueueRows runs={data.runs} open={openRun} showError={open.run} />}
  </section>;
}

function PhoneQueueRows({ runs, open, showError }: {
  runs: PhoneRunSummary[]; open: OpenPhoneRun; showError: ReturnType<typeof useTaskAction>['run'];
}) {
  const { t, date } = useFormats();
  return <ul className="difm-phone-queue">{runs.map((run) => <li key={run.id}>
    <a href={phoneRunHash(run.id)} title={run.title} onClick={(event) => {
      if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      event.preventDefault();
      showError({ work: async () => { location.hash = (await open({ id: run.id })).href; } });
    }}>{run.title}</a>
    <span className="difm-task-status">{t(runLabel(run))}</span>
    <time dateTime={new Date(run.at).toISOString()}>{date(new Date(run.at), { dateStyle: 'short', timeStyle: 'short' })}</time>
  </li>)}</ul>;
}

function ReviewCard({ review, busy, decide }: {
  review: PhoneReview; busy: boolean; decide: (approvalId: string, decision: 'approve' | 'reject') => void;
}) {
  const t = useT();
  const expiry = new Date(review.expiresAt);
  return <li>
    <strong>{review.server} · {review.tool}</strong>
    <small>{t('Review')} {review.id} · {review.state} {t('· Expires')} <time dateTime={expiry.toISOString()}>{expiry.toLocaleTimeString()}</time></small>
    <pre>{review.args}</pre>
    {review.state === 'pending' && <div className="difm-page-actions">
      <button type="button" className="difm-button" disabled={busy} onClick={() => decide(review.id, 'reject')}>{t('Deny action')}</button>
      <button type="button" className="difm-button is-primary" disabled={busy} onClick={() => decide(review.id, 'approve')}>{t('Approve action')}</button>
    </div>}
  </li>;
}

function Transcript({ detail }: { detail: PhoneRunDetail }) {
  const t = useT();
  return <section>
    <h3>{t('Transcript')}</h3>
    <h4>{t('You ·')} {detail.channel}</h4><p className="difm-task-prose">{detail.prompt}</p>
    {!!detail.activity.length && <details><summary>{t('Tool activity')}</summary>
      <ol>{detail.activity.map(({ label, detail }, index) => <li key={index}><strong>{label}</strong><pre>{detail}</pre></li>)}</ol>
    </details>}
    {detail.result && <><h4>{t('Assistant')}</h4><p className="difm-task-prose">{detail.result}</p></>}
    {!!detail.files.length && <><h4>{t('Attachments')}</h4><ul>{detail.files.map(({ id, name }) =>
      <li key={id}><a href={`#/library/${encodeURIComponent(id)}`}>{name}</a></li>)}</ul></>}
  </section>;
}

export function PhoneRunPage({ bridge, id }: { bridge: PhoneRunsBridge; id: string }) {
  const t = useT();
  const read = useCallback(() => bridge.detail({ id }), [bridge, id]);
  const { data: detail, error } = useTaskQuery({ bridge, read });
  const action = useTaskAction();
  const decide = (approvalId: string, decision: 'approve' | 'reject') => action.run({ work: async () => {
    if (!await bridge.decide({ id, approvalId, decision })) throw new Error('This review is no longer available.');
  } });
  return <section className="difm-card difm-task-section difm-phone-runs">
    <div className="difm-page-actions">
      <a className="difm-button" href={phoneQueueHash}>{t('Back to Inbox')}</a>
      {detail?.status === 'running' && <button type="button" className="difm-button" disabled={action.busy} onClick={() =>
        action.run({ work: async () => { if (!await bridge.stop({ id })) throw new Error('This run has already ended.'); } })}>{t('Stop run')}</button>}
    </div>
    {(error || action.error) && <p role="alert">{error || action.error}</p>}
    {!detail && !error && <p role="status">{t('Loading phone run…')}</p>}
    {detail && <>
      <div><p className="difm-task-type">{detail.channel}</p><h2>{detail.title}</h2><p role="status">{t(runLabel(detail))}</p></div>
      {!!detail.reviews.length && <section><h3>{t('Action reviews')}</h3><ul>{detail.reviews.map((review) =>
        <ReviewCard key={review.id} review={review} busy={action.busy} decide={decide} />)}</ul></section>}
      <Transcript detail={detail} />
    </>}
  </section>;
}
