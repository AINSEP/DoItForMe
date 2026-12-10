import { browserAccessInput, type BrowserAccess } from '@difm/contracts';
import { browserAccessLabel, RecipeTag } from './RecipePicker.tsx';
import { BrowserAccessField } from './BrowserAccessField.tsx';
import type { TaskUi } from '../ui.ts';
import { type Translate } from '../ui.ts';
import { useState } from 'react';
import type { Timing } from '@difm/scheduler';
import type { DesktopScheduleInput, ScheduleContext, ScheduleDelivery, ScheduleHistory, ScheduleProposal } from '@difm/contracts';

const dailyCadence = {
  daily: { compact: 'Daily · {time}', full: 'Daily at {time}' },
  weekdays: { compact: 'Weekdays · {time}', full: 'Weekdays at {time}' },
};

export function when(locale: string, { at, timezone }: { at: number | null; timezone?: string }) {
  if (at === null) return '—';
  return new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeStyle: 'short', timeZone: timezone }).format(at);
}

export function repeat(locale: string, t: Translate, { timing, timezone }: { timing: Timing; timezone?: string }, compact = false) {
  if (timing.kind === 'once') return compact ? t('Once') : t('Once · {date}', { date: when(locale, { at: timing.at, timezone }) });
  if (timing.kind === 'cron') return timing.expression;
  if (timing.kind === 'hourly') return t('Hourly at minute {minute}', { minute: timing.minute.toLocaleString(locale) });
  const time = new Intl.DateTimeFormat(locale, { timeStyle: 'short', timeZone: 'UTC' }).format(new Date(`2000-01-01T${timing.time}:00Z`));
  if (timing.kind === 'weekly') {
    const day = new Intl.DateTimeFormat(locale, { weekday: compact ? 'short' : 'long', timeZone: 'UTC' }).format(Date.UTC(2026, 0, 4 + timing.weekday));
    return t('{day} at {time}', { day, time });
  }
  return t(dailyCadence[timing.kind][compact ? 'compact' : 'full'], { time });
}

export function deliveryLabel(delivery: ScheduleDelivery, targets: ScheduleContext['deliveryTargets']) {
  if (delivery.kind === 'desktop') return 'Desktop notification';
  return targets.find(({ id, pairingId }) => id === delivery.id && pairingId === delivery.pairingId)?.label ?? delivery.id;
}

export function Proposals({ ui, proposals, context, busy, act, review }: {
  proposals: ScheduleProposal[]; context: ScheduleContext; busy: boolean;
  act: (input: { id: string; action: 'confirm' | 'dismiss'; browserAccess?: BrowserAccess }) => void;
  review: (id: string, show: (proposal: ScheduleProposal) => void) => void;
} & { ui: TaskUi }) {
  const { DialogForm, IconButton, WorkspaceDialog, useFormats } = ui;
  const { t, locale, number } = useFormats();
  const [proposal, setSelected] = useState<ScheduleProposal>();
  if (!proposals.length) return null;
  return <section className="difm-schedule-section"><h2>{t('Assistant proposals')}</h2>
    <ul className="difm-schedule-rows difm-schedule-list">
      {proposals.map(({ id, input, recipeTitle }) => <li className="difm-schedule-proposal-row" key={id}>
        <div className="difm-schedule-ellipsis"><strong title={input.name}>{input.name}</strong>
          {input.recipe && <RecipeTag t={t} title={recipeTitle ?? input.name} />}</div>
        <span className="difm-schedule-ellipsis">{repeat(locale, t, input)}
          {input.recipe && input.job.handler === 'run-prompt' && <> · {t(browserAccessLabel(input.job.input.browserAccess))}</>}</span>
        <IconButton label={t('Review schedule proposal')} icon="eye-line" disabled={busy} onClick={() => review(id, setSelected)} />
        <IconButton label={t('Dismiss')} icon="close-line" disabled={busy} onClick={() => act({ id, action: 'dismiss' })} />
      </li>)}
    </ul>
    {proposal && <WorkspaceDialog title={t('Review schedule proposal')} pending={busy} iconClose onClose={() => setSelected(undefined)}>
      <DialogForm onSubmit={(event) => {
        event.preventDefault();
        setSelected(undefined);
        const browserAccess = browserAccessInput.safeParse(new FormData(event.currentTarget).get('browserAccess'));
        act({ id: proposal.id, action: 'confirm', ...(browserAccess.success && { browserAccess: browserAccess.data }) });
      }} actions={<button className="difm-button is-primary" type="submit" disabled={busy}>{t('Confirm and create')}</button>}>
        <div className="difm-schedule-section">
          <h3>{proposal.input.name}</h3>
          {proposal.input.recipe && <RecipeTag t={t} title={proposal.recipeTitle ?? proposal.input.name} />}
          <p>{repeat(locale, t, proposal.input)} · {proposal.input.timezone}</p>
          <p>{t(proposal.input.enabled ? 'Enabled' : 'Paused')} · {t(proposal.input.catchUp ? 'Catch up once after wake or relaunch' : 'Skip missed runs')}</p>
          <JobProposal ui={ui} job={proposal.input.job} context={context} />
          <ProposalBrowserAccess ui={ui} input={proposal.input} />
          {proposal.input.delivery && <p>{t('Delivery ·')} {t(deliveryLabel(proposal.input.delivery, context.deliveryTargets))}</p>}
          {proposal.input.severity && <p>{t('Notification severity')} · {t(notificationSeverityLabels[proposal.input.severity])}</p>}
          <p>{t('Time limit: {duration}', { duration: number(proposal.input.limits.timeMs / 1000, { style: 'unit', unit: 'second' }) })}
            {proposal.input.limits.tokens > 0 && <> · {t('Reported token budget: {count}', { count: number(proposal.input.limits.tokens) })}</>}</p>
        </div>
      </DialogForm>
    </WorkspaceDialog>}
  </section>;
}

function ProposalBrowserAccess({ ui, input }: { ui: TaskUi; input: DesktopScheduleInput }) {
  const t = ui.useT();
  if (input.job.handler !== 'run-prompt') return null;
  const access = input.job.input.browserAccess;
  return input.recipe ? <p>{t(browserAccessLabel(access))}</p> : <BrowserAccessField ui={ui} initial={access} />;
}

function WatchProposal({ ui, input, conditional }: { input: { url: string; reader?: string; format?: 'feed' }; conditional?: boolean } & { ui: TaskUi }) {
  const { useT } = ui;
  const t = useT();
  return <p>{conditional ? t('Run when') : t('Watch')} {input.url}{conditional ? t(' changes') : ''}{input.reader ? t(' using {v1}', { v1: input.reader }) : input.format === 'feed' ? t(' as RSS or Atom') : ''}.</p>;
}

function JobProposal({ ui, job, context }: { job: DesktopScheduleInput['job']; context: ScheduleContext } & { ui: TaskUi }) {
  const { useFormats } = ui;
  const { t, number } = useFormats();
  if (job.handler === 'chat-retention') return <p>{t('Moves the oldest unpinned, inactive chats to Trash when active chat content exceeds {size}.', { size: number(job.input.thresholdBytes / 1_000_000_000, { style: 'unit', unit: 'gigabyte' }) })}</p>;
  if (job.handler === 'reminder') return <p className="difm-schedule-prompt">{job.input.text}</p>;
  if (job.handler === 'watch-url' || job.handler === 'watch-feed') return <WatchProposal ui={ui} input={job.input} />;
  return <PromptProposal ui={ui} input={job.input} context={context} />;
}

function PromptProposal({ ui, input, context }: {
  input: Extract<DesktopScheduleInput['job'], { handler: 'run-prompt' }>['input']; context: ScheduleContext;
} & { ui: TaskUi }) {
  const { useT } = ui;
  const t = useT();
  const template = context.templates.find(({ id }) => id === input.templateId);
  const engine = context.engines.find(({ id }) => id === input.engine)?.name ?? input.engine;
  return <div>
    <p>{t('Run with {engine}.', { engine: [engine, input.model].filter(Boolean).join(' · ') })}</p>
    {template && <p>{t(input.artifactKind ? 'Copy {title} ({type}) and save a draft of kind {kind}.' : 'Copy {title} ({type}) and save a draft.',
      { title: template.title, type: t(template.type), kind: input.artifactKind ?? '' })}</p>}
    {input.skill && <p>{t('Use saved skill {name}', { name: input.skill })}</p>}
    {input.documentTitle && <p>{t('Save output as {title} in Office Docs', { title: input.documentTitle })}</p>}
    {input.watch && <WatchProposal ui={ui} input={input.watch} conditional />}
    <p className="difm-schedule-prompt">{input.prompt}</p>
  </div>;
}

export function ChatPins({ ui, chats, busy, pin }: {
  chats: ScheduleContext['chats']; busy: boolean; pin: (input: { id: string; pinned: boolean }) => void;
} & { ui: TaskUi }) {
  const { useT } = ui;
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
const runTriggers = { 'catch-up': 'Catch-up', cron: 'Scheduled', manual: 'Run now' };
const runStatuses = {
  running: 'Running', succeeded: 'Completed', failed: 'Failed', limited: 'Limit reached', interrupted: 'Check result', skipped: 'Skipped',
};

export function RunStatus({ ui, status }: { status: ScheduleHistory['status'] } & { ui: TaskUi }) {
  const { useT } = ui;
  const t = useT();
  return <span className="difm-schedule-badge" data-run-status={status}>{t(runStatuses[status])}</span>;
}

function DeliveryResult({ ui, delivery, retry }: { delivery: NonNullable<ScheduleHistory['delivery']>; retry?: () => void } & { ui: TaskUi }) {
  const { useT } = ui;
  const t = useT();
  return <div>
    <p>{t('Delivery ·')} {t(delivery.label)} · {t(deliveryStatuses[delivery.status])}{delivery.attempts > 0 && t(' · Attempts: ') + delivery.attempts}</p>
    {delivery.status === 'uncertain' && <p>{t('The send may have reached its destination. Check the destination for the result.')}</p>}
    {(delivery.status === 'failed' || delivery.status === 'denied') && retry && <button onClick={retry}>{t('Retry delivery')}</button>}
  </div>;
}

export function History({ ui, items, title, more, busy, retry }: {
  items: ScheduleHistory[] | undefined; title: string; more?: () => void; busy: boolean; retry?: (id: string) => void;
} & { ui: TaskUi }) {
  const { useFormats } = ui;
  const { t, locale, number } = useFormats();
  return <section className="difm-schedule-section" aria-label={t('Schedule history')}>
    <h2>{title}</h2>
    {items?.length === 0 && <p>{t('No runs recorded.')}</p>}
    <ol className="difm-schedule-history">
      {items?.map((run) => <li className="difm-schedule-card" key={run.id}>
        <strong>{run.scheduleName}</strong>
        <div className="difm-schedule-run-meta">
          <span>{when(locale, { at: run.startedAt })} · {t(runTriggers[run.trigger])}</span>
          <RunStatus ui={ui} status={run.status} />
        </div>
        {run.slotAt !== null && <p>{t('Scheduled for')} {when(locale, { at: run.slotAt })}</p>}
        {run.status === 'interrupted' && <p>{t('This run was interrupted. Check its destination or run log for any changes it made.')}</p>}
        {run.summary && <p>{t(run.summary)}</p>}
        {run.delivery && <DeliveryResult ui={ui} delivery={run.delivery} retry={retry && !busy ? () => retry(run.id) : undefined} />}
        {run.usage.tokens > 0 && <p>{number(run.usage.tokens)} {t('tokens reported')}</p>}
        {!!run.entries.length && <details><summary>{t('Run log (')}{run.entries.length})</summary>
          <ul>{run.entries.map((entry, index) => <li key={index}>{entry}</li>)}</ul></details>}
      </li>)}
    </ol>
    {more && <button disabled={busy} onClick={more}>{t('Load older runs')}</button>}
  </section>;
}
import { notificationSeverityLabels } from '@difm/contracts';
