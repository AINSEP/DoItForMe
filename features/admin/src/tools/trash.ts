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

type Shown = { item: TrashItem; name: string; when: string };
type Clock = { locale: string | undefined; timeZone: string | undefined };

function movedAt(at: number, { locale, timeZone }: Clock, timeStyle: 'short' | 'medium') {
  return new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeStyle, timeZone }).format(at);
}

const lookOf = ({ item, name, when }: Shown) => JSON.stringify([item.kind, name, when]);

/** Only the rows a person could not tell apart from another are changed. */
function retell(rows: Shown[], change: (row: Shown, nth: number, of: number) => Shown) {
  const counts = new Map<string, number>();
  for (const row of rows) counts.set(lookOf(row), (counts.get(lookOf(row)) ?? 0) + 1);
  const seen = new Map<string, number>();
  return rows.map((row) => {
    const look = lookOf(row);
    const of = counts.get(look)!;
    if (of < 2) return row;
    seen.set(look, (seen.get(look) ?? 0) + 1);
    return change(row, seen.get(look)!, of);
  });
}

// A slug such as a plugin's name helps a person. A generated id does not.
const generated = /^[0-9a-f-]{16,}$/i;
const readableSlug = ({ slug }: TrashItem) => slug && !generated.test(slug) ? slug : undefined;

/** Title and time to the minute, then the seconds and owner-readable slug, then the position among equals. */
function shownItems(items: TrashItem[], clock: Clock) {
  const plain = items.map((item) => ({ item, name: item.title, when: movedAt(item.deletedAt, clock, 'short') }));
  const finer = retell(plain, ({ item, name }) => {
    const slug = readableSlug(item);
    return { item, name: slug ? `${name} (${slug})` : name, when: movedAt(item.deletedAt, clock, 'medium') };
  });
  return retell(finer, (row, nth, of) => ({ ...row, name: `${row.name} (${nth}/${of})` }));
}

/** The person's chosen language and their time zone. 'system' leaves the language to the computer. */
const clockFor = (values: AdminValues) => ({ timeZone }: AdminCaller): Clock => {
  const locale = values.read({ key: 'locale' });
  return { locale: typeof locale === 'string' && locale !== 'system' ? locale : undefined, timeZone };
};

// The card translates row labels, so the kind reads as it does on the Trash page.
function purgePreview(items: TrashItem[], clock: Clock) {
  const title = 'Delete permanently?';
  const rows = shownItems(items, clock).flatMap(({ item, name, when }) => [
    { label: item.kind, value: name }, { label: 'Moved to Trash', value: when },
  ]);
  const detail = `${items.length} ${items.length === 1 ? 'item' : 'items'} will be permanently deleted. This cannot be undone.`;
  return { title, confirmLabel: 'Delete permanently', detail, rows };
}

export function registerTrashCommands<C extends AdminCaller>({ registry, trash, values, changed, cleanup, assistantItem }: {
  registry: Pick<CommandRegistry<C>, 'register'>; trash: TrashService; values: AdminValues; changed: () => void; cleanup: () => Promise<void>;
  /** An item as the assistant may see it, with text from outside the app marked. */
  assistantItem: (item: TrashItem) => TrashItem;
}) {
  const command = defineCommand<C>();
  const allIds = () => trash.list().map(({ id }) => id);
  const matching = (ids: string[]) => {
    const selected = new Set(ids);
    return trash.list().filter(({ id }) => selected.has(id));
  };
  const targets = (items: TrashItem[]) => items.map((item) => ({ kind: 'trash-item', id: item.id, version: JSON.stringify(item) }));
  const clock = clockFor(values);
  const purge = async (ids: string[]) => {
    const result = trash.purge(ids);
    await cleanup();
    return result;
  };
  registry.register(command({ output: jsonOutput, id: 'trash.list',
    description: 'Search and list deleted records currently in Trash, newest first.\nUse when: Finding a Trash item\'s id before calling trash.restore, trash.purge, or trash.audit.\nDon\'t use when: Reading the deletion audit log for a single known Trash id — use trash.audit instead; checking automatic purge days — use trash.retention instead.\nArguments: Optional query (matches title, kind, slug, or recordId, max 240 chars), kind (exact kind filter, max 80 chars), deletedDay ("today" or "yesterday"), timeZone (IANA zone, defaults to caller timeZone), deletedAfter and deletedBefore (ISO 8601 datetime strings with offset).\nReturns: Array of TrashItem objects with id, recordId, kind, title, slug, deletedAt, purgeAt, deletedBy, and daysLeft.\nSide effects: None (read-only).\nFails when: Throws CommandRefusal with code INPUT on invalid filter values or datetime formats, or UNAVAILABLE if disabled.\nKeywords: list trash, deleted items, find in trash, recently deleted. Examples: "What did I delete today?"; "Find that deleted note in Trash so I can restore it".',
    input: filter, risk: 'read', apply: (input, caller) => {
      const items = trash.list({ ...input, timeZone: input.timeZone ?? caller.timeZone });
      return caller.actor === 'agent' ? items.map(assistantItem) : items;
    } }));
  registry.register(command({ output: jsonOutput, id: 'trash.restore',
    description: 'Restore one or more deleted records from Trash back to their original collections.\nUse when: Recovering deleted records after obtaining their Trash item IDs from trash.list.\nDon\'t use when: Permanently deleting items from Trash — use trash.purge or trash.empty instead; undoing the last assistant chat turn — use undo.apply instead.\nArguments: ids (required non-empty array of Trash item UUIDs from trash.list).\nReturns: TrashResult object with completed (restored Trash IDs) and failed ({ id, message }[] for missing items or owner-only collections).\nSide effects: Restores eligible items to their original stores, removes their Trash markers, and notifies listeners. Does not restore owner-only collections when called by the agent (reported in failed).\nFails when: Throws CommandRefusal with code INPUT if ids is empty or contains invalid UUIDs, BUSY while undoing, or UNAVAILABLE if disabled.\nKeywords: restore from trash, undelete, recover deleted item, bring back record. Examples: "Restore that task I accidentally deleted"; "Recover those two items from Trash".',
    input: selected, risk: 'local-reversible', apply: ({ ids }, caller) => trash.restore(ids, caller.actor) }));
  registry.register(command({ output: jsonOutput, id: 'trash.purge', approvalCopy: { title: 'Delete these permanently?', summary: 'Erases the listed items from Trash.', actionVerb: 'Delete permanently' },
    description: 'Permanently delete specific items from Trash so they can never be restored.\nUse when: The user asks to permanently erase selected Trash items after finding their IDs with trash.list.\nDon\'t use when: Emptying the entire Trash — use trash.empty instead; recovering deleted items — use trash.restore instead.\nArguments: ids (required non-empty array of Trash item UUIDs from trash.list).\nReturns: TrashResult object with completed (purged Trash IDs) and failed ({ id, message }[]).\nSide effects: Permanently deletes the selected Trash entries and runs post-purge storage cleanup. Requires owner approval (destructive risk) and cannot be undone.\nFails when: Throws CommandRefusal with code INPUT on invalid/empty ids, CHANGED if items changed during approval, CommandApprovalError if declined or cancelled, BUSY while undoing, or UNAVAILABLE if disabled.\nKeywords: purge trash, delete permanently, erase trash item, shred deleted. Examples: "Permanently delete that note from Trash"; "Erase these two items from Trash forever".',
    input: selected, risk: 'destructive', approvalBinding: revisionBinding('1', 'trash.purge', selected, ({ ids }) => targets(matching(ids))), approval: ({ ids }, caller) => purgePreview(matching(ids), clock(caller)), apply: ({ ids }) => purge(ids) }));
  registry.register(command({ output: jsonOutput, id: 'trash.empty', approvalCopy: { title: 'Empty the Trash?', summary: 'Erases everything in Trash.', actionVerb: 'Delete permanently' },
    description: 'Permanently delete every item currently in Trash.\nUse when: The user explicitly asks to empty Trash completely.\nDon\'t use when: Permanently deleting only specific items — use trash.purge instead; viewing what is in Trash first — use trash.list instead.\nArguments: None (empty object {}).\nReturns: TrashResult object with completed (purged Trash IDs) and failed ({ id, message }[]).\nSide effects: Permanently deletes all reviewed Trash items and runs storage cleanup. Requires owner approval (destructive risk) and cannot be undone.\nFails when: Throws CommandRefusal with code INPUT on unexpected fields, CHANGED if Trash contents changed during approval, CommandApprovalError if declined or cancelled, BUSY while undoing, or UNAVAILABLE if disabled.\nKeywords: empty trash, clear all trash, wipe deleted items, permanently empty bin. Examples: "Empty my Trash"; "Permanently delete everything in Trash".',
    input: emptyInput, risk: 'destructive', approvalBinding: revisionBinding('1', 'trash.empty', emptyInput, () => targets(trash.list())), approval: (_, caller) => purgePreview(trash.list(), clock(caller)),
    apply: (_, __, reviewed) => purge(reviewed?.map(({ id }) => id) ?? allIds()) }));
  registry.register(command({ output: jsonOutput, id: 'trash.audit',
    description: 'Read the deletion audit record for a single Trash item, including who deleted it and when.\nUse when: Checking who deleted a specific item (actor, turn, operationId) and its deletion timestamp after getting its id from trash.list.\nDon\'t use when: Listing deleted items in Trash — use trash.list instead; viewing general tool call history — use activity.list instead.\nArguments: id (required Trash item UUID from trash.list).\nReturns: TrashAudit object with id, recordId, kind, deletedAt, and deletedBy ({ actor, turn, operationId }), or null if not found.\nSide effects: None (read-only).\nFails when: Throws CommandRefusal with code INPUT if id is not a valid UUID, or UNAVAILABLE if disabled.\nKeywords: trash audit, who deleted, deletion log, deleted by. Examples: "Who deleted this item in Trash?"; "Check the deletion audit details for that Trash record".',
    input: z.strictObject({ id }),
    risk: 'read', apply: ({ id }) => trash.audit(id) }));
  registry.register(command({ output: jsonOutput, id: 'trash.retention',
    description: 'Read the current Trash automatic retention period (number of days or "never").\nUse when: Checking how long deleted items stay in Trash before automatic permanent deletion.\nDon\'t use when: Changing the Trash retention period — use trash.setRetention instead; checking backup retention — use workspace.backup.list instead.\nArguments: None (empty object {}).\nReturns: Retention value: 7, 30, 60, 90, or "never" (default is 30).\nSide effects: None (read-only).\nFails when: Throws CommandRefusal with code INPUT on unexpected fields, or UNAVAILABLE if disabled.\nKeywords: trash retention, auto delete days, how long trash stays, bin expiry. Examples: "How long do items stay in Trash before being deleted?"; "What is my current Trash retention setting?".',
    input: emptyInput, risk: 'read', apply: trash.retention }));
  registry.register(command({ output: jsonOutput, id: 'trash.setRetention',
    description: 'Set the automatic Trash retention policy for items moved to Trash in the future.\nUse when: Changing how many days future deleted items remain in Trash before auto-purge, or disabling auto-purge with "never".\nDon\'t use when: Only checking the current retention setting — use trash.retention instead; changing backup retention counts — use workspace.backup.schedule instead.\nArguments: days (required literal: 7, 30, 60, 90, or "never").\nReturns: The newly saved retention value (7, 30, 60, 90, or "never").\nSide effects: Saves trashRetentionDays in admin settings and notifies listeners. Does not alter purge dates on items already in Trash.\nFails when: Throws CommandRefusal with code INPUT if days is not one of 7, 30, 60, 90, or "never"; BUSY while undoing; UNAVAILABLE if disabled.\nKeywords: change trash retention, set auto purge days, keep trash forever, bin retention policy. Examples: "Keep deleted items in Trash for 90 days"; "Never auto-delete items from my Trash".',
    input: z.strictObject({ days }), risk: 'local-reversible', apply: (input) => {
      values.set({ key: trashRetentionKey, value: input.days });
      changed();
      return input.days;
    } }));
}
