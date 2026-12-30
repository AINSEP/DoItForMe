import { cronPreview } from '@jini-ai/ui';
import type { Timing } from '@difm/scheduler';
import type { Translate } from '../ui.ts';

const dailyCadence = {
  daily: { compact: 'Daily · {time}', full: 'Daily at {time}' },
  weekdays: { compact: 'Weekdays · {time}', full: 'Weekdays at {time}' },
};

export function when(locale: string, { at, timezone }: { at: number | null; timezone?: string }) {
  if (at === null) return '—';
  return new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeStyle: 'short', timeZone: timezone }).format(at);
}

// A cron expression is for the person editing it. Everywhere else it reads as its next run, in the schedule's own time zone.
function customTiming(locale: string, t: Translate, { expression, timezone, enabled, now }: {
  expression: string; timezone: string; enabled: boolean; now: number;
}, compact: boolean) {
  // A compact row already has its own next-run and status columns, so it only needs the expression checked.
  const count = compact || !enabled ? 0 : 1;
  const { error, runs: [next] } = cronPreview({ expression, timezone, now: new Date(now), count });
  // An expression that never matches a real date comes back as an error too.
  if (error || (count && !next)) return t('Invalid schedule');
  if (compact) return t('Custom schedule');
  if (!enabled) return t('Custom schedule · Paused');
  return t('Next: {time}', { time: when(locale, { at: next?.getTime() ?? null, timezone }) });
}

export function repeat(locale: string, t: Translate, { timing, timezone, enabled, now = Date.now() }: {
  timing: Timing; timezone: string; enabled: boolean; now?: number;
}, compact = false) {
  if (timing.kind === 'once') return compact ? t('Once') : t('Once · {date}', { date: when(locale, { at: timing.at, timezone }) });
  if (timing.kind === 'cron') return customTiming(locale, t, { expression: timing.expression, timezone, enabled, now }, compact);
  if (timing.kind === 'hourly') return t('Hourly at minute {minute}', { minute: timing.minute.toLocaleString(locale) });
  const time = new Intl.DateTimeFormat(locale, { timeStyle: 'short', timeZone: 'UTC' }).format(new Date(`2000-01-01T${timing.time}:00Z`));
  if (timing.kind === 'weekly') {
    const day = new Intl.DateTimeFormat(locale, { weekday: compact ? 'short' : 'long', timeZone: 'UTC' }).format(Date.UTC(2026, 0, 4 + timing.weekday));
    return t('{day} at {time}', { day, time });
  }
  return t(dailyCadence[timing.kind][compact ? 'compact' : 'full'], { time });
}
