import { z } from 'zod';

export const browserAccessInput = z.enum(['read-only', 'full', 'none']);
export type BrowserAccess = z.output<typeof browserAccessInput>;
export const defaultBrowserAccess: BrowserAccess = 'read-only';
export const browserAccessOptions = [
  { value: 'read-only', label: 'Read-only', detail: 'Can open and read web pages without clicking, typing, or downloading.' },
  { value: 'full', label: 'Full access', detail: 'Can act in the browser without individual approvals. Sign-in, passwords, and payments still require you.' },
  { value: 'none', label: 'None', detail: 'Cannot use the browser.' },
] as const;

const jobDetails = {
  'read-only': 'This job can read web pages in your Chrome. It cannot click, type, post or download.',
  full: 'This job can act in your Chrome without individual approvals. Sign-in, passwords and payments still require you.',
  none: 'Cannot use the browser.',
} as const;

export function browserAccessDetail(access: BrowserAccess, command: string, input?: unknown) {
  const schedule = command.startsWith('schedule.') || (command === 'work.setBrowserAccess' &&
    input && typeof input === 'object' && 'kind' in input && input.kind === 'schedule');
  return schedule ? jobDetails[access] : browserAccessOptions.find(({ value }) => value === access)?.detail ?? jobDetails.none;
}
