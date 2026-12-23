import { z } from 'zod';

export const secretId = z.uuid();
export const secretValue = z.string().max(8192).refine((value) => value.trim().length > 0 && !/[\x00-\x1f\x7f]/u.test(value));
export const secretCreate = z.strictObject({ label: z.string().trim().min(1).max(120), value: secretValue, redactInChat: z.boolean().optional() });
export const secretVersion = z.strictObject({ id: secretId, expectedRevision: z.int().positive() });
/** "Redact in chat": hide this exact value as [REDACTED] in chat, logs and tool results. */
export const secretRedact = secretVersion.extend({ on: z.boolean() });
/** The same toggle for a website password: by login id, or by site plus optional username. */
export const loginRedact = z.union([
  z.strictObject({ id: z.uuid(), on: z.boolean() }),
  // logins.ts imports this file, so the site is checked as a website origin by the command itself.
  z.strictObject({ site: z.string().trim().min(1).max(2048), username: z.string().max(320).optional(), on: z.boolean() }),
]);
/** Extra fields on website-login rows (logins.ts imports this file). */
export type LoginRedactState = { redactInChat?: boolean; redactable?: boolean };
/** One saved website login, named as the approval card shows it. */
export const loginDelete = z.strictObject({ site: z.string().trim().min(1).max(2048), username: z.string().max(320).optional() });
export type LoginRedactResult = { id: string; site: string; username: string; redactInChat: boolean };
export const secretRotate = secretVersion.extend({ value: secretValue });
export const secretAnswer = z.strictObject({ id: z.uuid(), value: secretValue.nullable(),
  fields: z.record(z.string().min(1).max(80), z.union([z.literal(''), secretValue])).optional() });
const cardField = z.strictObject({ name: z.string(), label: z.string(), hint: z.string().optional(), required: z.boolean().optional(),
  masked: z.boolean().optional(), secret: z.boolean().optional() });
const cardTitle = { id: z.uuid(), title: z.string() };
export const secretCard = z.discriminatedUnion('status', [
  z.strictObject({ ...cardTitle, status: z.literal('pending'), description: z.string(), submitLabel: z.string().optional(), fields: z.array(cardField).optional() }),
  z.strictObject({ ...cardTitle, title: z.string().optional(), status: z.enum(['saved', 'closed', 'failed', 'expired']) }),
]);

export type SecretSummary = {
  id: string;
  label: string;
  last4: string | null;
  revision: number;
  usedBy: readonly string[];
  worksFor?: readonly string[];
  /** On when the exact value is hidden as [REDACTED] in chat. */
  redactInChat?: boolean;
  /** False when the value is too short to hide (under 8 characters, or 12 when letters only). */
  redactable?: boolean;
};

export const secretCardQuery = z.strictObject({ id: z.uuid() });
/** Whether a card can still be answered, or how it ended. */
export const secretCardState = z.strictObject({ status: z.enum(['pending', 'saved', 'closed', 'failed', 'expired']) });

export const secretCardSavedEvent = 'difm:secret-card:saved';

export const SECRET_CHANNELS = {
  list: 'difm:secrets:list',
  create: 'difm:secrets:create',
  rotate: 'difm:secrets:rotate',
  delete: 'difm:secrets:delete',
  answer: 'difm:secrets:answer',
  cardStatus: 'difm:secrets:card-status',
} as const;

export interface SecretsBridge {
  list: () => Promise<SecretSummary[]>;
  create: (input: z.infer<typeof secretCreate>) => Promise<void>;
  rotate: (input: z.infer<typeof secretRotate>) => Promise<void>;
  delete: (input: z.infer<typeof secretVersion>) => Promise<void>;
  answer: (input: z.infer<typeof secretAnswer>) => Promise<void>;
  cardStatus: (input: z.infer<typeof secretCardQuery>) => Promise<z.infer<typeof secretCardState>>;
}
