import { z } from 'zod';
import { revisionBinding, defineCommand, jsonOutput, type CommandRegistry } from '@difm/commands';
import type { TrashItem } from '@difm/contracts';
import type { AdminCaller, AdminValues } from '../core/index.ts';
import type { TrashService } from '../adapters/trash/service.ts';
import { emptyInput } from './input.ts';

const id = z.uuid();
const selected = z.strictObject({ ids: z.array(id).min(1) });
const days = z.union([z.literal(7), z.literal(30), z.literal(60), z.literal(90), z.literal('never')]);
const filter = z.strictObject({
  query: z.string().max(240).optional(), kind: z.string().max(80).optional(),
  deletedDay: z.enum(['today', 'yesterday']).optional(),
  timeZone: z.string().max(80).optional(),
  deletedAfter: z.iso.datetime({ offset: true }).optional(), deletedBefore: z.iso.datetime({ offset: true }).optional(),
});

export const trashRetentionKey = 'trashRetentionDays';
export const readTrashRetention = (values: AdminValues) => days.safeParse(values.read({ key: trashRetentionKey })).data ?? 30;

export const moveToTrashReview = (kind: string, name: string) => ({
  title: `Move ${kind} to Trash?`, confirmLabel: 'Move to Trash', detail: name,
});

function purgePreview(items: TrashItem[]) {
  const title = 'Delete permanently?';
  const rows = items.map(({ title: itemTitle, kind, slug, recordId }) => `${itemTitle} · ${kind} · ${slug ?? recordId}`);
  const total = `${items.length} ${items.length === 1 ? 'item' : 'items'} will be permanently deleted. This cannot be undone.`;
  return { title, confirmLabel: 'Delete permanently', detail: [total, ...rows].join('\n\n') };
}

export function registerTrashCommands<C extends AdminCaller>({ registry, trash, values, changed, cleanup }: {
  registry: Pick<CommandRegistry<C>, 'register'>; trash: TrashService; values: AdminValues; changed: () => void; cleanup: () => Promise<void>;
}) {
  const command = defineCommand<C>();
  const allIds = () => trash.list().map(({ id }) => id);
  const matching = (ids: string[]) => {
    const selected = new Set(ids);
    return trash.list().filter(({ id }) => selected.has(id));
  };
  const targets = (items: TrashItem[]) => items.map((item) => ({ kind: 'trash-item', id: item.id, version: JSON.stringify(item) }));
  const purge = async (ids: string[]) => {
    const result = trash.purge(ids);
    await cleanup();
    return result;
  };
  registry.register(command({ output: jsonOutput, id: 'trash.list', description: 'Find deleted records in Trash by title, kind, ID or deletion time range. Use this to find a record before restoring it.',
    input: filter, risk: 'read', apply: (input, caller) => trash.list({ ...input, timeZone: input.timeZone ?? caller.timeZone }) }));
  registry.register(command({ output: jsonOutput, id: 'trash.restore', description: 'Restore one or more deleted records using Trash item IDs from trash.list.',
    input: selected, risk: 'local-reversible', apply: ({ ids }, caller) => trash.restore(ids, caller.actor) }));
  registry.register(command({ output: jsonOutput, id: 'trash.purge', description: 'Permanently delete the selected items from Trash.',
    input: selected, risk: 'destructive', approvalBinding: revisionBinding('1', 'trash.purge', selected, ({ ids }) => targets(matching(ids))), approval: ({ ids }) => purgePreview(matching(ids)), apply: ({ ids }) => purge(ids) }));
  registry.register(command({ output: jsonOutput, id: 'trash.empty', description: 'Permanently delete every item currently in Trash.',
    input: emptyInput, risk: 'destructive', approvalBinding: revisionBinding('1', 'trash.empty', emptyInput, () => targets(trash.list())), approval: () => purgePreview(trash.list()),
    apply: (_, __, reviewed) => purge(reviewed?.map(({ id }) => id) ?? allIds()) }));
  registry.register(command({ output: jsonOutput, id: 'trash.audit', description: 'View the deletion audit entry for a Trash item.', input: z.strictObject({ id }),
    risk: 'read', apply: ({ id }) => trash.audit(id) }));
  registry.register(command({ output: jsonOutput, id: 'trash.retention', description: 'Read the current Trash retention policy.',
    input: emptyInput, risk: 'read', apply: trash.retention }));
  registry.register(command({ output: jsonOutput, id: 'trash.setRetention', description: 'Set the automatic deletion policy for items moved to Trash in the future.',
    input: z.strictObject({ days }), risk: 'local-reversible', apply: (input) => {
      values.set({ key: trashRetentionKey, value: input.days });
      changed();
      return input.days;
    } }));
}
