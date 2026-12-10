import type { Schedule } from '@difm/scheduler';
import { scheduleInput, type DesktopScheduleInput } from '@difm/contracts';

function normalize(value: string) {
  return value.normalize('NFKC').replace(/[’‘]/gu, "'").trim().replace(/\s+/gu, ' ').toLowerCase();
}

function sameReminder(left: DesktopScheduleInput, right: DesktopScheduleInput) {
  const a = left.job;
  const b = right.job;
  return left.timing.kind === 'once' && right.timing.kind === 'once' && left.timing.at === right.timing.at
    && a.handler === 'reminder' && b.handler === 'reminder' && normalize(a.input.text) === normalize(b.input.text);
}

function jobIdentity(job: DesktopScheduleInput['job']) {
  if (job.handler !== 'run-prompt') return job.input;
  const { browserAccess: _browserAccess, ...intent } = job.input;
  return intent;
}

function sameRecipe(left: DesktopScheduleInput, right: DesktopScheduleInput) {
  return left.recipe?.id === right.recipe?.id && left.recipe?.source === right.recipe?.source
    && JSON.stringify(left.delivery) === JSON.stringify(right.delivery) && left.timezone === right.timezone
    && JSON.stringify(left.timing) === JSON.stringify(right.timing)
    && JSON.stringify(jobIdentity(left.job)) === JSON.stringify(jobIdentity(right.job));
}

function sameRequest(left: DesktopScheduleInput, right: DesktopScheduleInput) {
  const a = left.job;
  const b = right.job;
  const delivery = JSON.stringify(left.delivery) === JSON.stringify(right.delivery);
  if (left.recipe || right.recipe) return sameRecipe(left, right);
  if ([left.timing, right.timing].some(({ kind }) => kind === 'once')) return delivery && sameReminder(left, right);
  if (a.handler !== b.handler) return false;
  return normalize(left.name) === normalize(right.name)
    || (delivery && left.timezone === right.timezone && JSON.stringify(left.timing) === JSON.stringify(right.timing)
      && JSON.stringify(jobIdentity(a)) === JSON.stringify(jobIdentity(b)));
}

export function equivalentSchedule(schedules: readonly Schedule[], requested: DesktopScheduleInput) {
  const matches = schedules.flatMap((schedule) => {
    const { id, name, timing, timezone, enabled, catchUp, job, limits } = schedule;
    const delivery = 'delivery' in schedule ? schedule.delivery : undefined;
    const severity = 'severity' in schedule ? schedule.severity : undefined;
    const recipe = 'recipe' in schedule ? schedule.recipe : undefined;
    const parsed = scheduleInput.safeParse({ name, timing, timezone, enabled, catchUp, job, limits, delivery, severity, recipe });
    return parsed.success && sameRequest(parsed.data, requested) ? [{ id, schedule, input: parsed.data }] : [];
  });
  if (matches.length <= 1) return matches[0];
  const exactTiming = matches.filter(({ input }) => input.timezone === requested.timezone
    && JSON.stringify(input.timing) === JSON.stringify(requested.timing));
  if (exactTiming.length === 1) return exactTiming[0];
  throw new Error('Several schedules match this request. Choose an existing schedule to update.');
}
