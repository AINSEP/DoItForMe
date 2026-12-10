import { z } from 'zod';

export const browserAccessInput = z.enum(['read-only', 'full', 'none']);
export type BrowserAccess = z.output<typeof browserAccessInput>;
export const defaultBrowserAccess: BrowserAccess = 'read-only';
export const browserAccessOptions = [
  { value: 'read-only', label: 'Read-only', detail: 'Can open and read web pages without clicking, typing, or downloading.' },
  { value: 'full', label: 'Full access', detail: 'Can act in the browser without individual approvals. Sign-in, passwords, and payments still require you.' },
  { value: 'none', label: 'None', detail: 'Cannot use the browser.' },
] as const;
