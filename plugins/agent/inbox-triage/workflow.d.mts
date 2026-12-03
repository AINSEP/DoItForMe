import type { DatabaseSync } from 'node:sqlite';
import type { z } from 'zod';
import type { MailAccount, MailSummary, MailMessage, TriageCard, triageChanges,
  triageList, triageQueue, triageReview, triageUpdate } from '../../../apps/desktop/src/contracts/inbox-triage.ts';
import type { TaskService } from '../../../apps/desktop/src/main/tasks/service.ts';

type Actor = 'user' | 'agent';
export const cardType: 'email-triage';
export const batchSize: number;
export function accountId(provider: MailAccount['provider'], name: string): string;
export function normalizeMessage<M extends MailSummary>(message: M): M;
export function bindQueue(ports: { db: DatabaseSync; tasks: TaskService }): {
  find: (source: { accountId: string; messageId: string }) => string | undefined;
  get: (input: { id: string }) => TriageCard;
  list: (input: z.output<typeof triageList>) => z.output<typeof triageQueue>;
  upsert: (input: { account: MailAccount; mail: MailMessage; changes?: z.output<typeof triageChanges>; actor: Actor }) =>
    { id: string; created: boolean };
  update: (input: z.output<typeof triageUpdate>, actor: Actor) => TriageCard;
  review: (input: z.output<typeof triageReview>, actor: Actor) => { card: TriageCard; todos: string[] };
};
