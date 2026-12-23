import { z } from 'zod';
import type { EventLink } from './types.ts';

const title = z.string().trim().min(1).max(120);
const key = z.string().trim().min(1).max(120);

export const eventLinkConfig = z.strictObject({
  name: title,
  profile: z.enum(['standard', 'github']),
  targetId: z.string().min(1).max(120),
  priority: z.enum(['low', 'normal', 'high']).optional(),
  labels: z.array(title).max(20).optional(),
  fields: z.strictObject({ title: key, details: key.optional(), fallbackTitle: title }),
});

export const eventLinkId = z.strictObject({ id: z.uuid() });
export const eventLinkChange = z.strictObject({
  id: z.uuid(), action: z.enum(['pause', 'resume', 'replace', 'end-overlap', 'delete']), endNow: z.boolean().optional(),
});
export const eventLinkDisposition = z.strictObject({ id: z.uuid(), action: z.enum(['retry', 'dismiss']) });

export const eventLinkRequest = z.discriminatedUnion('action', [
  z.strictObject({ action: z.literal('overview') }),
  z.strictObject({ action: z.literal('create'), input: eventLinkConfig }),
  z.strictObject({ action: z.literal('change'), input: eventLinkChange }),
  z.strictObject({ action: z.literal('event'), input: eventLinkDisposition }),
]);

export type EventLinkConfig = z.output<typeof eventLinkConfig>;
export type EventLinkChange = z.output<typeof eventLinkChange>;
export type EventLinkDisposition = z.output<typeof eventLinkDisposition>;
export type EventLinkTarget = { id: string; name: string; priority: boolean; priorityRequired?: boolean };

/** A target with the labels of the required fields no event can fill. Offer it only when there are none. */
export type EventLinkTargetCheck = EventLinkTarget & { missing: readonly string[] };

// The field map fills the title, the details and the default priority. No other task field has a source.
export function eventLinkTarget({ id, name, fields }: {
  id: string; name: string; fields: readonly { key: string; label: string; required?: boolean }[];
}): EventLinkTargetCheck {
  const priority = fields.find(({ key }) => key === 'priority');
  return { id, name, priority: Boolean(priority), ...(priority?.required && { priorityRequired: true }),
    missing: fields.filter(({ key, required }) => required && key !== 'priority').map(({ label }) => label) };
}
export type EventLinkOverview = {
  targets: EventLinkTarget[];
  links: (EventLink & { address: string; targetName: string; unseen: boolean; overlap: boolean; pending: number; note?: string })[];
  attention: { id: string; linkId: string; title: string | null; receivedAt: number; reason: 'target-unavailable' | 'unusable-fields' }[];
  listenerUnavailable: boolean;
};

export type EventLinkDispositionResult = { id: string; action: EventLinkDisposition['action']; created?: boolean; message?: string };

export type EventLinksUiBridge = {
  overview: () => Promise<EventLinkOverview>;
  create: (input: EventLinkConfig) => Promise<unknown>;
  change: (input: EventLinkChange) => Promise<unknown>;
  event: (input: EventLinkDisposition) => Promise<EventLinkDispositionResult>;
  reveal?: (input: { id: string }) => Promise<string | null>;
};
