import { z } from 'zod';

const datePairMessage = 'Provide both since and until, or omit both for the last seven UTC dates.';
export const dateWindowMessage = 'Choose a date window from 1 to 31 days.';

export function outsideDateWindow(since: string, until: string) {
  const length = (Date.parse(until) - Date.parse(since)) / 86_400_000;
  return length < 0 || length > 30;
}

export const weeklyInput = z.strictObject({ since: z.iso.date().optional(), until: z.iso.date().optional() })
  .superRefine(({ since, until }, ctx) => {
    if ((since === undefined) !== (until === undefined)) {
      ctx.addIssue({ code: 'custom', path: [since === undefined ? 'since' : 'until'], message: datePairMessage });
    }
    // Refused here so the caller is told why; an error thrown while running reaches it without the reason.
    if (since !== undefined && until !== undefined && outsideDateWindow(since, until)) {
      ctx.addIssue({ code: 'custom', path: ['until'], message: dateWindowMessage });
    }
  });
export type ReportInput = z.infer<typeof weeklyInput>;

export function dateRange({ since, until, now }: ReportInput & { now: () => number }) {
  if (since !== undefined && until !== undefined) return { since, until };
  if (since !== undefined || until !== undefined) throw new Error(datePairMessage);
  const end = new Date(now());
  const start = new Date(end);
  start.setUTCDate(start.getUTCDate() - 6);
  return { since: start.toISOString().slice(0, 10), until: end.toISOString().slice(0, 10) };
}
