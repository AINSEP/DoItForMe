export const browserOperations = ['snapshot', 'navigate', 'click', 'fill', 'select', 'scroll', 'wait_for', 'extract_table', 'screenshot'] as const;
export type BrowserOperation = typeof browserOperations[number];

export type BrowserStep = {
  input: unknown;
  chatId: string;
  signal: AbortSignal;
  report?: (state: { pending: true } | { pending: false; decision: 'abandoned' | 'approved' | 'expired' }) => void;
};

export type BrowserProvider = {
  capabilities: Readonly<Record<BrowserOperation, boolean>>;
  stop(): void;
  origin(): string | undefined;
} & { [Operation in BrowserOperation]: (step: BrowserStep) => Promise<unknown> };
