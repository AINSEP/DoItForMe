import { Cron } from 'croner';
import type { Timing } from '../types.js';

export function cronExpression({ timing }: { timing: Timing }): string {
  if (timing.kind === 'once') throw new Error('One-time schedules do not use cron.');
  if (timing.kind === 'cron') return timing.expression.trim();
  if (timing.kind === 'hourly') return `${timing.minute} * * * *`;
  if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(timing.time)) throw new Error('Enter a 24-hour time as HH:MM.');
  const [hour, minute] = timing.time.split(':').map(Number);
  const day = timing.kind === 'weekdays' ? '1-5' : '*';
  return `${minute} ${hour} * * ${timing.kind === 'weekly' ? timing.weekday : day}`;
}

function validateTimeZone(timezone: string) {
  try {
    new Intl.DateTimeFormat('en', { timeZone: timezone });
  } catch {
    throw new Error('Enter a valid timezone, such as America/Los_Angeles.');
  }
}

function validatedExpression(timing: Timing) {
  const expression = cronExpression({ timing });
  if (expression.length > 180 || expression.split(/\s+/).length !== 5) {
    throw new Error('Cron needs five fields: minute, hour, day of month, month, and day of week.');
  }
  return expression;
}

function occurrenceAfter(expression: string, timezone: string) {
  const cron = new Cron(expression, { timezone, mode: '5-part' });
  return (after: number) => cron.nextRun(new Date(after))?.getTime();
}

export function recurrence({ timing, timezone }: { timing: Exclude<Timing, { kind: 'once' }>; timezone: string }) {
  return occurrenceAfter(validatedExpression(timing), timezone);
}

export function nextOccurrence({ timing, timezone, after }: { timing: Timing; timezone: string; after: number }): number {
  validateTimeZone(timezone);
  if (timing.kind === 'once') return oneTimeOccurrence(timing.at);
  const expression = validatedExpression(timing);
  let next: number | undefined;
  try {
    next = occurrenceAfter(expression, timezone)(after);
  } catch (error) {
    throw new Error(`Invalid cron expression. ${error instanceof Error ? error.message : ''}`);
  }
  if (next === undefined) throw new Error('This cron expression has no future occurrence.');
  return next;
}

function oneTimeOccurrence(at: number) {
  if (!Number.isSafeInteger(at) || at < 1 || at > 8_640_000_000_000_000) throw new Error('Enter a valid date and time.');
  return at;
}
