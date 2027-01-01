import type { ToolSpendQuote } from '@jini-ai/core';
import { z } from 'zod';

/** One labelled value a person reads before allowing a request on scheduled runs. */
export type ApprovalRow = { label: string; value: string };

/** What an approval caller asks for, in the parts a schedule grant holds fixed or lets vary. */
export type ApprovalSubject = {
  toolId: string;
  /** Where the request goes and everything that must stay the same. */
  target: unknown;
  /** The state of the tool that runs it. A new revision ends the grant. */
  revision: string;
  /** What may change between runs when the schedule allows it. Omitted when nothing may. */
  content?: unknown;
  title: string;
  rows: ApprovalRow[];
  /** A purchase or payment. It always asks. */
  spends?: boolean;
  deletes?: boolean;
  /** Only trusted command code can supply a maximum. Never read it from the tool arguments. */
  quote?: ToolSpendQuote;
};

export const maxGrantCalls = 20;

const scheduleId = z.uuid();
const requestId = z.string().regex(/^[a-f0-9]{64}$/u);
export const scheduleApprovalActions = [
  z.strictObject({ action: z.literal('approvals'), id: scheduleId }),
  z.strictObject({ action: z.literal('allow-approval'), id: scheduleId, requestId, maxCallsPerRun: z.number().int().min(1).max(maxGrantCalls) }),
  z.strictObject({ action: z.literal('remove-approval'), id: scheduleId, grantId: z.uuid() }),
  z.strictObject({ action: z.literal('approval-content'), id: scheduleId, allow: z.boolean() }),
  z.strictObject({ action: z.literal('dismiss-approval'), id: scheduleId, requestId }),
] as const;

export type ScheduleLimit = { currency: string; capMicros: number };
export type ScheduleApprovalView = {
  limit?: ScheduleLimit;
  allowContentChanges: boolean;
  grants: { id: string; title: string; rows: ApprovalRow[]; maxCallsPerRun: number }[];
  requests: { id: string; title: string; rows: ApprovalRow[]; spends: boolean; replacesGrantId?: string }[];
};

const opaque = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$|^[0-9a-f]{32,}$/iu;
const words = (key: string) => {
  const spaced = key.replace(/([a-z0-9])([A-Z])/g, '$1 $2').replace(/[_-]+/g, ' ').toLowerCase();
  return spaced.charAt(0).toUpperCase() + spaced.slice(1);
};

type Line = { label: string; value: unknown };

const nested = ({ label, value }: Line): Line[] => Array.isArray(value)
  ? value.map((item, index) => ({ label: value.length === 1 ? label : `${label} ${index + 1}`, value: item }))
  : Object.entries(value as object).map(([key, item]) => ({ label: label ? `${label} › ${words(key)}` : words(key), value: item }));

const lines = (line: Line): Line[] => typeof line.value === 'object' && line.value !== null ? nested(line).flatMap(lines) : [line];

/** Request arguments as labelled lines: no JSON, and internal ids are left out and said to be. */
export function approvalRows(args: unknown): ApprovalRow[] {
  const all = lines({ label: '', value: args }).filter(({ value }) => value !== undefined && value !== null && value !== '');
  const rows = all.filter(({ value }) => !opaque.test(String(value)))
    .map(({ label, value }) => ({ label: label || 'Value', value: String(value) }));
  if (rows.length < all.length) rows.push({ label: 'Internal ids', value: 'Some values are internal ids and are not shown.' });
  return rows;
}
