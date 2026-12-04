import type { LoginBrowserFields, LoginCredentials, LoginFillResult } from './logins.ts';

export const browserOperations = ['snapshot', 'navigate', 'click', 'fill', 'submit', 'select', 'scroll', 'wait_for', 'extract_table', 'screenshot'] as const;
export type BrowserOperation = typeof browserOperations[number];

export type BrowserStep = {
  input: unknown;
  chatId: string;
  signal: AbortSignal;
  report?: (state: { pending: true } | { pending: false; decision: 'abandoned' | 'approved' | 'expired' }) => void;
  approveSubmission?: (form: { url: string; label: string; fields: { label: string; value: string }[] }) => Promise<boolean>;
};

export type BrowserProvider = {
  capabilities: Readonly<Record<BrowserOperation, boolean>>;
  stop(): void;
  origin(): string | undefined;
  fillLogin?(step: { input: LoginBrowserFields; credentials: LoginCredentials; chatId: string; signal: AbortSignal }): Promise<LoginFillResult>;
} & { [Operation in BrowserOperation]: (step: BrowserStep) => Promise<unknown> };
