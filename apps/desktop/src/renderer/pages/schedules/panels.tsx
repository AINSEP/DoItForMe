import { useFormats, type Translate } from '../../i18n/index.ts';
import { useT } from '@jini-ai/ui';
import { useState } from 'react';
import type { Timing } from '@difm/scheduler';
import type { DesktopScheduleInput, ScheduleContext, ScheduleDelivery, ScheduleHistory, ScheduleProposal } from '../../../contracts/schedules.ts';

export function when(locale: string, { at, timezone }: { at: number | null; timezone?: string }) {
  if (at === null) return '—';
  return new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeStyle: 'short', timeZone: timezone }).format(at);
}

export function repeat(locale: string, t: Translate, { timing, timezone }: { timing: Timing; timezone?: string }) {
  if (timing.kind === 'once') return t('Once · {date}', { date: when(locale, { at: timing.at, timezone }) });
  if (timing.kind === 'cron') return timing.expression;
  if (timing.kind === 'hourly') return t('Hourly at minute {minute}', { minute: timing.minute.toLocaleString(locale) });
  const time = new Intl.DateTimeFormat(locale, { timeStyle: 'short', timeZone: 'UTC' }).format(new Date(`2000-01-01T${timing.time}:00Z`));
  if (timing.kind === 'weekly') {
    const day = new Intl.DateTimeFormat(locale, { weekday: 'long', timeZone: 'UTC' }).format(Date.UTC(2026, 0, 4 + timing.weekday));
    return t('{day} at {time}', { day, time });
  }
  return t(timing.kind === 'daily' ? 'Daily at {time}' : 'Weekdays at {time}', { time });
}

export function deliveryLabel(delivery: ScheduleDelivery, targets: ScheduleContext['deliveryTargets']) {
  if (delivery.kind === 'desktop') return 'Desktop notification';
  return targets.find(({ id, pairingId }) => id === delivery.id && pairingId === delivery.pairingId)?.label ?? delivery.id;
}

export function Proposals({ proposals, context, busy, act }: {
  proposals: ScheduleProposal[]; context: ScheduleContext; busy: boolean;
  act: (input: { id: string; action: 'confirm' | 'dismiss' }) => void;
}) {
  const { t, locale, number } = useFormats();
  if (!proposals.length) return null;
  return <section className="difm-schedule-section"><h2>{t('Assistant proposals')}</h2>
    {proposals.map(({ id, input }) => <article className="difm-schedule-card" key={id}>
      <h3>{input.name}</h3>
      <p>{repeat(locale, t, input)} · {input.timezone} · {input.enabled ? t('Enabled') : t('Paused')} · {input.catchUp ? t('Catch up once on launch') : t('Skip missed runs')}</p>
      <JobProposal job={input.job} context={context} />
      {input.delivery && <p>{t('Delivery ·')} {t(deliveryLabel(input.delivery, context.deliveryTargets))}</p>}
      <p>{t('Time limit: {duration}', { duration: number(input.limits.timeMs / 1000, { style: 'unit', unit: 'second' }) })}
        {input.limits.tokens > 0 && <> · {t('Reported token budget: {count}', { count: number(input.limits.tokens) })}</>}</p>
      <div className="difm-schedule-actions">
        <button disabled={busy} onClick={() => act({ id, action: 'confirm' })}>{t('Confirm and create')}</button>
        <button disabled={busy} onClick={() => act({ id, action: 'dismiss' })}>{t('Dismiss')}</button>
      </div>
    </article>)}
  </section>;
}

function WatchProposal({ input, conditional }: { input: { url: string; reader?: string; format?: 'feed' }; conditional?: boolean }) {
  const t = useT();
  return <p>{conditional ? t('Run when') : t('Watch')} {input.url}{conditional ? t(' changes') : ''}{input.reader ? t(' using {v1}', { v1: input.reader }) : input.format === 'feed' ? t(' as RSS or Atom') : ''}.</p>;
}

function JobProposal({ job, context }: { job: DesktopScheduleInput['job']; context: ScheduleContext }) {
  const { t, number } = useFormats();
  if (job.handler === 'chat-retention') return <p>{t('Moves the oldest unpinned, inactive chats to Trash when active chat content exceeds {size}.', { size: number(job.input.thresholdBytes / 1_000_000_000, { style: 'unit', unit: 'gigabyte' }) })}</p>;
  if (job.handler === 'reminder') return <p className="difm-schedule-prompt">{job.input.text}</p>;
  if (job.handler === 'watch-url') return <WatchProposal input={job.input} />;
  const { input } = job;
  const template = context.templates.find(({ id }) => id === input.templateId);
  const engine = context.engines.find(({ id }) => id === input.engine)?.name ?? input.engine;
  return <div>
    <p>{t('Run with {engine}.', { engine: [engine, input.model].filter(Boolean).join(' · ') })}</p>
    {template && <p>{t(input.artifactKind ? 'Copy {title} ({type}) and save a draft of kind {kind}.' : 'Copy {title} ({type}) and save a draft.',
      { title: template.title, type: t(template.type), kind: input.artifactKind ?? '' })}</p>}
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
    <summary>{t('Protect chats from retention')}</summary>
    <label className="difm-schedule-filter">{t('Find a chat')}<input type="search" value={filter} onChange={(event) => {
      setFilter(event.currentTarget.value); setLimit(20);
    }} /></label>
    {!matches.length && <p>{t('No chats found.')}</p>}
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
    {matches.length > limit && <button onClick={() => setLimit(limit + 20)}>{t('Show more chats')}</button>}
  </details>;
}

const deliveryStatuses = { pending: 'Pending', leased: 'Sending', dispatching: 'Sending',
  delivered: 'Delivered', denied: 'Unavailable', failed: 'Failed', uncertain: 'Unknown' };

function DeliveryResult({ delivery, retry }: { delivery: NonNullable<ScheduleHistory['delivery']>; retry?: () => void }) {
  const t = useT();
  return <div>
    <p>{t('Delivery ·')} {delivery.label} · {t(deliveryStatuses[delivery.status])}{delivery.attempts > 0 && t(' · Attempts: ') + delivery.attempts}</p>
    {delivery.status === 'uncertain' && <p>{t('The send may have reached its destination. Check the destination for the result.')}</p>}
    {(delivery.status === 'failed' || delivery.status === 'denied') && retry && <button onClick={retry}>{t('Retry delivery')}</button>}
  </div>;
}

export function History({ items, title, more, busy, retry }: {
  items: ScheduleHistory[] | undefined; title: string; more?: () => void; busy: boolean; retry?: (id: string) => void;
}) {
  const { t, locale, number } = useFormats();
  return <section className="difm-schedule-section" aria-label={t('Schedule history')}>
    <h2>{title}</h2>
    {items?.length === 0 && <p>{t('No runs recorded.')}</p>}
    <ol className="difm-schedule-history">
      {items?.map((run) => <li className="difm-schedule-card" key={run.id}>
        <strong>{run.scheduleName}</strong>
        <p>{when(locale, { at: run.startedAt })} · {run.trigger === 'catch-up' ? t('Launch catch-up') : run.trigger === 'cron' ? t('Scheduled') : t('Run now')} · {t(run.status)}</p>
        {run.slotAt !== null && <p>{t('Scheduled for')} {when(locale, { at: run.slotAt })}</p>}
        {run.summary && <p>{run.summary}</p>}
        {run.delivery && <DeliveryResult delivery={run.delivery} retry={retry && !busy ? () => retry(run.id) : undefined} />}
        {run.usage.tokens > 0 && <p>{number(run.usage.tokens)} {t('tokens reported')}</p>}
        {!!run.entries.length && <details><summary>{t('Run log (')}{run.entries.length})</summary>
          <ul>{run.entries.map((entry, index) => <li key={index}>{entry}</li>)}</ul></details>}
      </li>)}
    </ol>
    {more && <button disabled={busy} onClick={more}>{t('Load older runs')}</button>}
  </section>;
}
