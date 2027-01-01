import { watchIntervals, type DesktopScheduleInput, type FeedWatchInput } from '@difm/contracts';

type Timing = DesktopScheduleInput['timing'];

export function intervalTiming(minutes: number): Timing {
  if (minutes < 60) return { kind: 'cron', expression: `*/${minutes} * * * *` };
  if (minutes === 60) return { kind: 'hourly', minute: 0 };
  if (minutes === 1440) return { kind: 'daily', time: '00:00' };
  return { kind: 'cron', expression: `0 */${minutes / 60} * * *` };
}

/** The Watches interval a schedule's timing stands for, if it has one. */
export function timingInterval(timing: Timing): FeedWatchInput['everyMinutes'] | undefined {
  if (timing.kind === 'hourly') return 60;
  if (timing.kind === 'daily') return 1440;
  if (timing.kind !== 'cron') return;
  return watchIntervals.find((minutes) => {
    const interval = intervalTiming(minutes);
    return interval.kind === 'cron' && interval.expression === timing.expression;
  });
}
