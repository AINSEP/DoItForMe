import { CommandRefusal, revisionBinding } from '@difm/commands';
import { requireInteractiveApproval, type DesktopScheduleInput } from '@difm/contracts';
import { z } from 'zod';
import type { createDesktopSchedules } from '../adapters/schedule/service.ts';
import { cardText, scheduleCard } from './schedule-preview.ts';
import { command, jsonOutput, type TaskCommandCaller, type TaskCommandSink } from './shared.ts';

const input = z.strictObject({
  id: z.uuid().describe('Pending proposal ID from schedule.overview or schedule.propose, or previewId from schedule.previewRecipe.'),
  action: z.enum(['apply', 'dismiss']),
});

function cadence({ timing, timezone }: DesktopScheduleInput, locale?: string) {
  switch (timing.kind) {
    case 'once': return new Intl.DateTimeFormat(locale, { dateStyle: 'full', timeStyle: 'short', timeZone: timezone }).format(timing.at);
    case 'cron': return timing.expression;
    case 'hourly': return 'Hourly at minute ' + timing.minute;
    case 'weekly': return ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'][timing.weekday] + ' at ' + timing.time;
    case 'daily': return 'Daily at ' + timing.time;
    case 'weekdays': return 'Weekdays at ' + timing.time;
  }
}

function reviewedInput(input: DesktopScheduleInput, previous?: DesktopScheduleInput): DesktopScheduleInput {
  const job = input.job;
  const prior = previous?.job;
  const reviewedJob = job.handler === 'run-prompt' && prior?.handler === 'run-prompt'
    ? { ...job, input: { ...job.input, browserAccess: job.input.browserAccess ?? prior.input.browserAccess } }
    : job;
  return { ...input, job: reviewedJob, severity: input.severity ?? previous?.severity };
}

function promptRows({ job, limits }: DesktopScheduleInput) {
  if (job.handler !== 'run-prompt') return [];
  const { engine, model, templateId, artifactKind, watch, skill, documentTitle } = job.input;
  const settings = [
    ['Engine', engine], ['Model', model], ['Model token budget', String(limits.tokens)],
    ['Task template', templateId], ['Draft kind', artifactKind], ['Skill', skill], ['Document title', documentTitle],
    ['Watch address', watch?.url], ['Watch format', watch?.format], ['Feed reader', watch?.reader],
  ] as const;
  return settings.flatMap(([label, value]) => value ? [{ label, value: cardText(value) }] : []);
}

function proposalRows(value: DesktopScheduleInput, locale?: string) {
  return [
    { label: 'When', value: cadence(value, locale) + ' (' + value.timezone + ')' },
    { label: 'Saved status', value: value.enabled ? 'Enabled' : 'Paused' },
    { label: 'Run missed occurrences', value: value.catchUp ? 'Yes' : 'No' },
    { label: 'Run time limit', value: value.limits.timeMs / 1000 + ' seconds' },
    ...promptRows(value),
    ...(value.severity ? [{ label: 'Notification priority', value: value.severity }] : []),
  ];
}

export function registerScheduleProposalReview(registry: TaskCommandSink, schedules: ReturnType<typeof createDesktopSchedules>) {
  const pending = ({ id }: { id: string }, caller: TaskCommandCaller) => {
    requireInteractiveApproval(caller);
    const proposal = schedules.proposals.list().find((item) => item.id === id);
    if (!proposal) throw new CommandRefusal('INPUT', 'This schedule proposal expired or was already reviewed.');
    return proposal;
  };
  const reviewed = (data: z.output<typeof input>, caller: TaskCommandCaller) => {
    const proposal = pending(data, caller);
    const match = data.action === 'apply' ? schedules.equivalent(proposal.input) : undefined;
    const previous = match && { id: match.id, input: match.input };
    return { proposal, previous };
  };
  registry.register(command({ id: 'schedule.reviewProposal', input, output: jsonOutput,
    example: { id: '00000000-0000-4000-8000-000000000001', action: 'apply' },
    usageNotes: 'Find the pending proposal ID in schedule.overview. Request apply or dismiss and wait for the person to answer the card.',
    description: 'Request approval in app chat to apply or dismiss one pending schedule proposal. Use the pending ID from schedule.overview or schedule.propose, or the previewId from schedule.previewRecipe. Pass action "apply" to save exactly the proposed schedule or "dismiss" to discard the pending proposal. Returns the saved schedule or {id, dismissed: true}. Requires an interactive app chat and a person’s approval. An expired, declined, or changed proposal cannot be applied. Examples: "Save that proposed morning reminder"; "Dismiss the proposed weekly digest".',
    risk: 'local-reversible', agentNeedsPerson: true,
    approvalBinding: revisionBinding('1', 'schedule.reviewProposal', input, (data, caller) => JSON.stringify(reviewed(data, caller))),
    approval: (data, caller) => {
      const { proposal, previous } = reviewed(data, caller);
      const value = reviewedInput(proposal.input, previous?.input);
      if (data.action === 'dismiss') return scheduleCard(schedules, value, 'Dismiss schedule proposal', [
        { label: 'Effect', value: 'Discard this proposal without saving a schedule.' },
        ...proposalRows(value, schedules.locale?.()),
      ]);
      const effect = previous ? 'Update existing schedule: ' + cardText(previous.input.name) : 'Create a new schedule.';
      return scheduleCard(schedules, value, 'Save proposed schedule', [
        { label: 'Effect', value: effect }, ...proposalRows(value, schedules.locale?.()),
      ]);
    },
    apply: (data, caller) => {
      const { id, input: proposed } = pending(data, caller);
      if (data.action === 'apply') return proposed.recipe ? schedules.recipes.confirm({ previewId: id }) : schedules.proposals.confirm({ id });
      schedules.proposals.dismiss({ id });
      return { id, dismissed: true };
    },
  }));
}
