import { z } from 'zod';

export const secretId = z.uuid();
export const secretValue = z.string().max(8192).refine((value) => value.trim().length > 0 && !/[\x00-\x1f\x7f]/u.test(value));
export const secretCreate = z.strictObject({ label: z.string().trim().min(1).max(120), value: secretValue });
export const secretVersion = z.strictObject({ id: secretId, expectedRevision: z.int().positive() });
export const secretRotate = secretVersion.extend({ value: secretValue });
export const secretAnswer = z.strictObject({ id: z.uuid(), value: secretValue.nullable(),
  fields: z.record(z.string().min(1).max(80), z.union([z.literal(''), secretValue])).optional() });
const cardField = z.strictObject({ name: z.string(), label: z.string(), hint: z.string().optional(), required: z.boolean().optional(),
  masked: z.boolean().optional(), secret: z.boolean().optional() });
const cardTitle = { id: z.uuid(), title: z.string() };
export const secretCard = z.discriminatedUnion('status', [
  z.strictObject({ ...cardTitle, status: z.literal('pending'), description: z.string(), submitLabel: z.string().optional(), fields: z.array(cardField).optional() }),
  z.strictObject({ ...cardTitle, title: z.string().optional(), status: z.enum(['saved', 'closed', 'failed']) }),
]);

export type SecretSummary = {
  id: string;
  label: string;
  last4: string | null;
  revision: number;
  usedBy: readonly string[];
  worksFor?: readonly string[];
};

export const secretCardSavedEvent = 'difm:secret-card:saved';

export const SECRET_CHANNELS = {
  list: 'difm:secrets:list',
  create: 'difm:secrets:create',
  rotate: 'difm:secrets:rotate',
  delete: 'difm:secrets:delete',
  answer: 'difm:secrets:answer',
} as const;

export interface SecretsBridge {
  list: () => Promise<SecretSummary[]>;
  create: (input: z.infer<typeof secretCreate>) => Promise<void>;
  rotate: (input: z.infer<typeof secretRotate>) => Promise<void>;
  delete: (input: z.infer<typeof secretVersion>) => Promise<void>;
  answer: (input: z.infer<typeof secretAnswer>) => Promise<void>;
}
