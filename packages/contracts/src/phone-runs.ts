import { z } from 'zod';

export const phoneRunsChannel = 'difm:phone-runs:request';
export const phoneRunsChanged = 'difm:phone-runs:changed';

export const phoneRunRequest = z.discriminatedUnion('action', [
  z.strictObject({ action: z.literal('list'), before: z.number().int().positive().optional() }),
  z.strictObject({ action: z.literal('detail'), id: z.uuid() }),
  z.strictObject({ action: z.literal('stop'), id: z.uuid() }),
  z.strictObject({ action: z.literal('decide'), id: z.uuid(), approvalId: z.uuid(), decision: z.enum(['approve', 'reject']) }),
  z.strictObject({ action: z.literal('open'), id: z.uuid().optional() }),
]);

export type PhoneRunStatus = 'running' | 'completed' | 'failed' | 'stopped' | 'interrupted';
export type PhoneRunSummary = { id: string; channel: string; title: string; at: number; status: PhoneRunStatus; waiting: number };
export type PhoneReview = {
  id: string; server: string; tool: string; args: string; expiresAt: number;
  state: 'pending' | 'approved' | 'denied' | 'expired' | 'cancelled';
};
export type PhoneRunDetail = PhoneRunSummary & {
  prompt: string; result: string; activity: { label: string; detail: string }[];
  files: { id: string; name: string }[]; reviews: PhoneReview[];
};

export interface PhoneRunsBridge {
  list(input: { before?: number }): Promise<{ runs: PhoneRunSummary[]; next?: number }>;
  detail(input: { id: string }): Promise<PhoneRunDetail>;
  open?(input: { id?: string }): Promise<{ href: string }>;
  stop(input: { id: string }): Promise<boolean>;
  decide(input: { id: string; approvalId: string; decision: 'approve' | 'reject' }): Promise<boolean>;
  onChanged(input: { listener: () => void }): () => void;
}

export const phoneQueueHash = '#/tasks?view=needs-you&queue=phone';

export function phoneRunHash(id: string) {
  return `#/tasks?view=needs-you&phoneRun=${encodeURIComponent(id)}`;
}

export function phoneRunFromLink(value: string) {
  // difm://work-inbox links went to phones before the Inbox page became the Needs you tab; they still open.
  if (!/^difm:\/\/(?:tasks\?view=needs-you&|work-inbox\?)phoneRun=[a-f\d-]+$/iu.test(value)) return;
  const id = z.uuid().safeParse(new URL(value).searchParams.get('phoneRun'));
  if (id.success) return id.data;
}
