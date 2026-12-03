import { z } from 'zod';
import { taskStatus } from './tasks.ts';

const provider = z.enum(['gmail', 'imap']);
const messageId = z.string().min(1).max(256);
const accountId = z.string().regex(/^(gmail|imap)-[a-f0-9]{64}$/u);
export const mailAccount = z.strictObject({ id: accountId, provider, label: z.string().min(1).max(510) });
export const mailSummary = z.strictObject({
  messageId, subject: z.string().max(240), from: z.string().max(300), receivedAt: z.iso.datetime(),
  unread: z.boolean(), newsletter: z.boolean(),
});
export const mailMessage = mailSummary.extend({ body: z.string().max(2400), bodyTruncated: z.boolean() });
export const accountInput = z.strictObject({ accountId });
export const messageInput = accountInput.extend({ messageId });
export const priority = z.enum(['urgent', 'follow-up', 'normal', 'low']);
export const proposal = z.strictObject({
  kind: z.enum(['to-do', 'follow-up']), title: z.string().trim().min(1).max(120), dueDate: z.iso.date().optional(),
});
export const triageChanges = z.strictObject({ priority: priority.optional(), draft: z.string().trim().max(8000).optional(),
  proposals: z.array(proposal).max(8).optional() });
export const triageUpsert = messageInput.extend(triageChanges.shape);
export const cardInput = z.strictObject({ id: z.uuid() });
const version = cardInput.extend({ revision: z.number().int().min(1) });
export const triageUpdate = version.extend(triageChanges.shape);
export const triageReview = version.extend({
  decision: z.enum(['approve', 'dismiss']),
  accept: z.array(z.number().int().min(0).max(7)).max(8).optional(),
});
export const triageList = z.strictObject({
  state: z.enum(['pending', 'reviewed', 'all']).optional(),
  offset: z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER - 30).optional(),
});
export const triageTab = z.enum(['draft', 'follow-ups', 'source']);
export const triageOpen = cardInput.partial().extend({ tab: triageTab.optional(), state: z.enum(['reviewed']).optional() });

const source = mailSummary.extend({ account: mailAccount, url: z.url({ protocol: /^https$/u }).nullable() });
export const cardSummary = z.strictObject({ id: z.uuid(), title: z.string(), status: taskStatus, priority,
  revision: z.number().int(), source, proposals: z.array(proposal) });
export const triageCard = cardSummary.extend({ draft: z.string() });
export const triageQueue = z.strictObject({ cards: z.array(cardSummary), nextOffset: z.number().int().nullable() });
export const triageRefresh = z.strictObject({ created: z.number().int(), existing: z.number().int(),
  failed: z.number().int(), accounts: z.number().int(), setupNeeded: z.array(provider) });
export const triageContext = z.strictObject({ enabled: z.boolean() });

export type MailAccount = z.infer<typeof mailAccount>;
export type MailSummary = z.infer<typeof mailSummary>;
export type MailMessage = z.infer<typeof mailMessage>;
export type TriageCard = z.infer<typeof triageCard>;
export type CardSummary = z.infer<typeof cardSummary>;

export const INBOX_TRIAGE_CHANNELS = {
  context: 'difm:triage:context', list: 'difm:triage:list', get: 'difm:triage:get', refresh: 'difm:triage:refresh',
  open: 'difm:triage:open', openSource: 'difm:triage:open-source', source: 'difm:triage:source',
  update: 'difm:triage:update', review: 'difm:triage:review',
} as const;

export interface InboxTriageBridge {
  context: () => Promise<z.infer<typeof triageContext>>;
  list: (input: z.infer<typeof triageList>) => Promise<z.infer<typeof triageQueue>>;
  get: (input: z.infer<typeof cardInput>) => Promise<TriageCard>;
  refresh: () => Promise<z.infer<typeof triageRefresh>>;
  open: (input: z.infer<typeof triageOpen>) => Promise<unknown>;
  openSource: (input: z.infer<typeof cardInput>) => Promise<{ url: string; launched: boolean }>;
  source: (input: z.infer<typeof cardInput>) => Promise<{ account: MailAccount; message: MailMessage; untrustedMail: true }>;
  update: (input: z.infer<typeof triageUpdate>) => Promise<TriageCard>;
  review: (input: z.infer<typeof triageReview>) => Promise<{ card: TriageCard; todos: string[] }>;
}
