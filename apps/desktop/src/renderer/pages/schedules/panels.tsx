import { useState } from 'react';
import { useT } from '@jini-ai/ui';
import type { Timing } from '@difm/scheduler';
import type { DesktopScheduleInput, ScheduleContext, ScheduleDelivery, ScheduleHistory, ScheduleProposal } from '../../../contracts/schedules.ts';

export function when({ at, timezone }: { at: number | null; timezone?: string }) {
  if (at === null) return '—';
  return new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short', timeZone: timezone }).format(at);
}

export function repeat({ timing, timezone }: { timing: Timing; timezone?: string }) {
  if (timing.kind === 'once') return 'Once · ' + when({ at: timing.at, timezone });
  if (timing.kind === 'cron') return timing.expression;
  if (timing.kind === 'hourly') return `Hourly at minute ${timing.minute}`;
  if (timing.kind === 'weekly') {
    const day = new Intl.DateTimeFormat(undefined, { weekday: 'long', timeZone: 'UTC' }).format(Date.UTC(2026, 0, 4 + timing.weekday));
    return `${day} at ${timing.time}`;
  }
  return `${timing.kind === 'daily' ? 'Daily' : 'Weekdays'} at ${timing.time}`;
}

export function deliveryLabel(delivery: ScheduleDelivery, targets: ScheduleContext['deliveryTargets']) {
  if (delivery.kind === 'desktop') return 'Desktop notification';
  return targets.find(({ id, pairingId }) => id === delivery.id && pairingId === delivery.pairingId)?.label ?? delivery.id;
}

export function Proposals({ proposals, context, busy, act }: {
  proposals: ScheduleProposal[]; context: ScheduleContext; busy: boolean;
  act: (input: { id: string; action: 'confirm' | 'dismiss' }) => void;
}) {
  if (!proposals.length) return null;
  return <section className="difm-schedule-section"><h2>Assistant proposals</h2>
    {proposals.map(({ id, input }) => <article className="difm-schedule-card" key={id}>
      <h3>{input.name}</h3>
      <p>{repeat(input)} · {input.timezone} · {input.enabled ? 'Enabled' : 'Paused'} · {input.catchUp ? 'Catch up once on launch' : 'Skip missed runs'}</p>
      <JobProposal job={input.job} context={context} />
      {input.delivery && <p>Delivery · {deliveryLabel(input.delivery, context.deliveryTargets)}</p>}
      <p>Time limit {input.limits.timeMs / 1000}s{input.limits.tokens ? ` · Reported token budget ${input.limits.tokens}` : ''}</p>
      <div className="difm-schedule-actions">
        <button disabled={busy} onClick={() => act({ id, action: 'confirm' })}>Confirm and create</button>
        <button disabled={busy} onClick={() => act({ id, action: 'dismiss' })}>Dismiss</button>
      </div>
    </article>)}
  </section>;
}

function WatchProposal({ input, conditional }: { input: { url: string; reader?: string; format?: 'feed' }; conditional?: boolean }) {
  return <p>{conditional ? 'Run when' : 'Watch'} {input.url}{conditional ? ' changes' : ''}{input.reader ? ` using ${input.reader}` : input.format === 'feed' ? ' as RSS or Atom' : ''}.</p>;
}

function JobProposal({ job, context }: { job: DesktopScheduleInput['job']; context: ScheduleContext }) {
  if (job.handler === 'chat-retention') return <p>Moves the oldest unpinned, inactive chats to Trash when active chat content exceeds {job.input.thresholdBytes / 1_000_000_000} GB.</p>;
  if (job.handler === 'reminder') return <p className="difm-schedule-prompt">{job.input.text}</p>;
  if (job.handler === 'watch-url') return <WatchProposal input={job.input} />;
  const { input } = job;
  const template = context.templates.find(({ id }) => id === input.templateId);
  const engine = context.engines.find(({ id }) => id === input.engine)?.name ?? input.engine;
  return <div>
    <p>Run with {engine}{input.model ? ` · ${input.model}` : ''}.</p>
    {template && <p>Copy {template.title} ({template.type}) and save a draft{input.artifactKind ? ` of kind ${input.artifactKind}` : ''}.</p>}
    {input.watch && <WatchProposal input={input.watch} conditional />}
    <p className="difm-schedule-prompt">{input.prompt}</p>
  </div>;
}

export function ChatPins({ chats, busy, pin }: {
  chats: ScheduleContext['chats']; busy: boolean; pin: (input: { id: string; pinned: boolean }) => void;
}) {
  const t = useT();
  const [filter, setFilter] = useState('');
  const [limit, setLimit] = useState(20);
  const matches = chats.filter(({ id, title }) => `${title ?? ''} ${id}`.toLowerCase().includes(filter.toLowerCase()));
  return <details className="difm-schedule-card">
    <summary>Protect chats from retention</summary>
    <label className="difm-schedule-filter">Find a chat<input type="search" value={filter} onChange={(event) => {
      setFilter(event.currentTarget.value); setLimit(20);
    }} /></label>
    {!matches.length && <p>No chats found.</p>}
    <ul className="difm-schedule-plain">{matches.slice(0, limit).map(({ id, title, pinned }) => {
      const label = title?.trim() || t('Untitled chat');
      return <li key={id}>
        <span>{label}</span>
        <button disabled={busy} onClick={() => pin({ id, pinned: !pinned })}
          aria-label={pinned ? t('Unpin {title}', { title: label }) : t('Pin {title}', { title: label })}>
          {pinned ? t('Unpin') : t('Pin')}
        </button>
      </li>;
    })}</ul>
    {matches.length > limit && <button onClick={() => setLimit(limit + 20)}>Show more chats</button>}
  </details>;
}

const deliveryStatuses = { pending: 'Pending', leased: 'Sending', dispatching: 'Sending',
  delivered: 'Delivered', denied: 'Unavailable', failed: 'Failed', uncertain: 'Unknown' };

function DeliveryResult({ delivery, retry }: { delivery: NonNullable<ScheduleHistory['delivery']>; retry?: () => void }) {
  return <div>
    <p>Delivery · {delivery.label} · {deliveryStatuses[delivery.status]}{delivery.attempts > 0 && ' · Attempts: ' + delivery.attempts}</p>
    {delivery.status === 'uncertain' && <p>The send may have reached its destination. Check the destination for the result.</p>}
    {(delivery.status === 'failed' || delivery.status === 'denied') && retry && <button onClick={retry}>Retry delivery</button>}
  </div>;
}

export function History({ items, title, more, busy, retry }: {
  items: ScheduleHistory[] | undefined; title: string; more?: () => void; busy: boolean; retry?: (id: string) => void;
}) {
  return <section className="difm-schedule-section" aria-label="Schedule history">
    <h2>{title}</h2>
    {items?.length === 0 && <p>No runs recorded.</p>}
    <ol className="difm-schedule-history">
      {items?.map((run) => <li className="difm-schedule-card" key={run.id}>
        <strong>{run.scheduleName}</strong>
        <p>{when({ at: run.startedAt })} · {run.trigger === 'catch-up' ? 'Launch catch-up' : run.trigger === 'cron' ? 'Scheduled' : 'Run now'} · {run.status}</p>
        {run.slotAt !== null && <p>Scheduled for {when({ at: run.slotAt })}</p>}
        {run.summary && <p>{run.summary}</p>}
        {run.delivery && <DeliveryResult delivery={run.delivery} retry={retry && !busy ? () => retry(run.id) : undefined} />}
        {run.usage.tokens > 0 && <p>{run.usage.tokens.toLocaleString()} tokens reported</p>}
        {!!run.entries.length && <details><summary>Run log ({run.entries.length})</summary>
          <ul>{run.entries.map((entry, index) => <li key={index}>{entry}</li>)}</ul></details>}
      </li>)}
    </ol>
    {more && <button disabled={busy} onClick={more}>Load older runs</button>}
  </section>;
}
