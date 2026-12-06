import { z } from 'zod';
import { taskStatus } from './tasks.ts';

export const emailReviewType = 'email-triage';
export const triagePageSize = 30;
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
const queueState = z.enum(['pending', 'reviewed']);
const offset = z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER - triagePageSize);
export const triageList = z.strictObject({ state: z.enum(['pending', 'reviewed', 'all']).optional(), offset: offset.optional() });
export const triageTab = z.enum(['draft', 'follow-ups', 'source']);
const queueLocation = z.strictObject({ state: queueState.optional(), offset: offset.optional() });
export const triageOpen = z.union([cardInput.extend({ tab: triageTab.optional() }), queueLocation]);
export type TriageLocation = z.infer<typeof triageOpen>;
export function triageHash(location: TriageLocation) {
  const params = new URLSearchParams({ queue: 'email' });
  if ('id' in location) {
    params.set('task', location.id);
    if (location.tab && location.tab !== 'draft') params.set('tab', location.tab);
  } else {
    if (location.state === 'reviewed') params.set('state', location.state);
    if (location.offset) params.set('offset', String(location.offset));
  }
  return '#/work-inbox?' + params.toString();
}
export function triageLocation(params: URLSearchParams): TriageLocation | undefined {
  if (params.get('queue') !== 'email') return;
  const id = z.uuid().safeParse(params.get('task')).data;
  return id ? { id, tab: triageTab.safeParse(params.get('tab')).data ?? 'draft' } : {
    state: queueState.safeParse(params.get('state')).data ?? 'pending',
    offset: offset.safeParse(Number(params.get('offset') ?? 0)).data ?? 0,
  };
}

const source = mailSummary.extend({ account: mailAccount, url: z.url({ protocol: /^https$/u }).nullable() });
export const cardSummary = z.strictObject({ id: z.uuid(), title: z.string(), status: taskStatus, priority,
  revision: z.number().int(), source, proposals: z.array(proposal) });
export const triageCard = cardSummary.extend({ draft: z.string() });
export const triageQueue = z.strictObject({ cards: z.array(cardSummary), nextOffset: z.number().int().nullable() });
export const triageRefresh = z.strictObject({ created: z.number().int(), existing: z.number().int(),
  failed: z.number().int(), accounts: z.number().int(), setupNeeded: z.array(provider) });
export const triageContext = z.strictObject({ enabled: z.boolean(), location: triageOpen.optional() });
export const triageSource = z.strictObject({ account: mailAccount, message: mailMessage, untrustedMail: z.literal(true) });
export const triageReviewResult = z.strictObject({ card: triageCard, todos: z.array(z.uuid()) });
export const triageOpenResult = z.strictObject({ href: z.string() });
export const triageOpenSourceResult = z.strictObject({ url: z.string(), launched: z.boolean() });

export type MailAccount = z.infer<typeof mailAccount>;
export type MailSummary = z.infer<typeof mailSummary>;
export type MailMessage = z.infer<typeof mailMessage>;
export type TriageCard = z.infer<typeof triageCard>;
export type CardSummary = z.infer<typeof cardSummary>;
