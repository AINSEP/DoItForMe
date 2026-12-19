import { revisionBinding, CommandRefusal } from '@difm/commands';
import { defineCommand, jsonOutput, type ApprovalPreview, type Caller } from '@difm/commands';
import { z } from 'zod';
import { fieldsSchema, pageNumber, pageRange, reviewSubmission, scanEngine, tableSchema, type LibraryImport, type LibraryPreview } from '@difm/contracts';
import { libraryItem, libraryLinkKinds, type Library, type LibraryItem } from '../core/index.js';
import type { MediaEdits } from '../core/media-port.js';
import type { ScanCommands } from '../core/scan/commands.js';
import { librarySearch, libraryTags } from '../core/schemas.js';
import { ocrExcerpt } from '../core/scan/excerpt.js';
import { nativeOutput, type LibraryAccess } from './native.js';
import { visibleItem } from './library.js';
import { scanCommands } from './scan.js';

const id = z.uuid();
const taskId = id.optional();
const targetLink = z.strictObject({ kind: z.enum(libraryLinkKinds), targetId: z.string().min(1).max(160) });
const filter = z.strictObject({
  ...librarySearch, link: targetLink.optional(), limit: z.number().int().min(1).max(100).optional(),
  offset: z.number().int().min(0).optional(),
});
export const requestInput = z.discriminatedUnion('type', [
  z.strictObject({ type: z.literal('list'), filter }),
  z.strictObject({ type: z.literal('pick'), taskId }),
  z.strictObject({ type: z.literal('mediaState'), id }),
  z.strictObject({ type: z.literal('mediaReview'), id, token: z.uuid(), accept: z.boolean() }),
  z.strictObject({ type: z.literal('mediaUndo'), id, revision: z.string().regex(/^[a-f0-9]{64}$/u) }),
  z.strictObject({ type: z.enum(['get', 'text', 'delete', 'export', 'preview', 'play', 'links']), id }),
  z.strictObject({ type: z.enum(['link', 'unlink']), id, link: targetLink }),
  z.strictObject({ type: z.literal('tags'), id, tags: libraryTags }),
  z.strictObject({ type: z.literal('share'), id, shared: z.boolean() }),
  z.strictObject({ type: z.literal('ocr'), id, range: pageRange.optional(), engine: scanEngine }),
  z.strictObject({ type: z.literal('ocr-state'), id }),
  z.strictObject({ type: z.literal('ocr-preview'), id, page: pageNumber }),
  z.strictObject({ type: z.literal('extract-fields'), id, range: pageRange.optional(), schema: fieldsSchema }),
  z.strictObject({ type: z.literal('extract-table'), id, range: pageRange.optional(), schema: tableSchema }),
  z.strictObject({ type: z.literal('extract-save'), id, submission: reviewSubmission }),
]);
const drop = z.strictObject({ filePaths: z.array(z.string().min(1).max(32_768)).min(1).max(20), taskId });

type Ports<C extends Caller> = {
  library: Library;
  scan: ScanCommands;
  mediaEdits: MediaEdits;
  access: LibraryAccess<C>;
  validateTask: (input: { id: string; actor: C['actor'] }) => void;
  moveToTrash: (id: string, caller: C) => void;
  reviewTrash: (name: string) => ApprovalPreview;
  actions: {
    pick: (input: { taskId?: string }) => Promise<LibraryImport>;
    drop: (input: { filePaths: string[]; taskId?: string }) => Promise<LibraryImport>;
    export: (input: { id: string }) => Promise<boolean>;
  };
  preview: (item: LibraryItem) => Promise<LibraryPreview>;
  readText: (item: LibraryItem) => Promise<{ text: string; truncated: boolean } | null>;
  play: (input: { id: string }) => string;
};

function allowed<C extends Caller>({ library, id, caller, access }: { library: Library; id: string; caller: C; access: LibraryAccess<C> }) {
  caller.signal?.throwIfAborted();
  return caller.actor === 'user' ? libraryItem({ id, library })
    : visibleItem({ library, reference: 'LIB:' + id, chatId: caller.scope, approved: access(caller).approved });
}

const fileId = z.strictObject({ id });

function libraryLinks<C extends Caller>({ library, validateTask, access }: Ports<C>) {
  const command = defineCommand<C>();
  const linkInput = fileId.extend({ link: targetLink });
  const itemLinks = (input: z.output<typeof fileId>, caller: C) => {
    allowed({ library, ...input, caller, access });
    return library.links(input);
  };
  return [command({ output: jsonOutput, id: 'library.linkTask', description: 'Link a Library item to an available task.',
    input: linkInput, risk: 'local-reversible', background: true, apply: (input, caller) => {
      if (input.link.kind !== 'task') throw new CommandRefusal('INPUT', 'Choose a task to attach this item to.');
      return library.link({ ...input, authorize: () => {
        allowed({ library, ...input, caller, access });
        validateTask({ id: input.link.targetId, actor: caller.actor });
      } });
    } }),
  command({ output: jsonOutput, id: 'library.unlink', description: 'Remove a link from a Library item.',
    risk: 'local-reversible', background: true, input: linkInput,
    riskFor: (_, { actor }) => actor === 'agent' ? 'destructive' : 'local-reversible',
    approvalBinding: revisionBinding('1', 'library.unlink', linkInput, (input, caller) => JSON.stringify(itemLinks(input, caller))),
    apply: (input, caller) => {
      if (caller.actor === 'user') return library.unlink(input);
      const expected = JSON.stringify(itemLinks(input, caller));
      return library.unlink({ ...input, authorize: () => {
        if (JSON.stringify(itemLinks(input, caller)) !== expected) throw new CommandRefusal('INPUT', 'The Library links changed. Review the current links.');
      } });
    } }),
  command({ output: jsonOutput, id: 'library.links', description: 'List the links of a Library item.',
    risk: 'read', background: true, input: fileId, apply: itemLinks })];
}

function libraryEdits<C extends Caller>({ library, moveToTrash, reviewTrash, access }: Ports<C>) {
  const command = defineCommand<C>();
  return [command({ output: jsonOutput, id: 'library.delete', description: 'Move a Library file, document, spreadsheet, slide deck or media item to Trash after approval in chat.',
    risk: 'destructive', input: fileId,
    approvalBinding: revisionBinding('1', 'library.delete', fileId, (input, caller) => JSON.stringify(allowed({ library, ...input, caller, access }))),
    approval: (input, caller) => reviewTrash(allowed({ library, ...input, caller, access }).name),
    apply: (input, caller) => {
      allowed({ library, ...input, caller, access });
      moveToTrash(input.id, caller);
      return true;
    } }),
  command({ output: jsonOutput, id: 'library.tags', description: 'Replace tags on a Library item.',
    risk: 'local-reversible', background: true, input: fileId.extend({ tags: libraryTags }),
    apply: (input, caller) => library.tags({ ...input, authorize: () => { allowed({ library, ...input, caller, access }); } }) }),
  command({ output: jsonOutput, id: 'library.share', description: 'Change chat visibility of a Library item.',
    risk: 'local-reversible', uiOnly: true, input: fileId.extend({ shared: z.boolean() }), apply: library.share })];
}

function libraryNative<C extends Caller>({ library, preview, play, readText, scan, actions, mediaEdits: media }: Ports<C>) {
  const command = defineCommand<C>();
  return [command({ ...nativeOutput, id: 'library.mediaState', input: fileId, risk: 'read',
    description: 'Inspect the current Media item.', apply: ({ id }) => media.inspect(id) }),
  command({ ...nativeOutput, id: 'library.mediaReview', input: fileId.extend({ token: z.uuid(), accept: z.boolean() }), risk: 'local-reversible',
    description: 'Review an image proposal.', apply: ({ id, token, accept }) => media.review(id, token, accept) }),
  command({ ...nativeOutput, id: 'library.mediaUndo', input: fileId.extend({ revision: z.string().regex(/^[a-f0-9]{64}$/u) }), risk: 'local-reversible',
    description: 'Undo the current image edit.', apply: ({ id, revision }) => media.undo(id, revision) }),
  command({ ...nativeOutput, id: 'library.pick', input: z.strictObject({ taskId }), risk: 'bulk',
    description: 'Import files selected by the user.', apply: actions.pick }),
  command({ ...nativeOutput, id: 'library.drop', input: drop, risk: 'bulk',
    description: 'Import local files dropped by the user.', apply: actions.drop }),
  command({ ...nativeOutput, id: 'library.export', input: fileId, risk: 'external',
    approvalBinding: revisionBinding('1', 'library.export', fileId, ({ id }) => JSON.stringify(library.get({ id }) ?? null)),
    description: 'Save a Library item to a folder chosen by the user.', apply: actions.export }),
  command({ ...nativeOutput, id: 'library.play', input: fileId, risk: 'read',
    description: 'Open a local media stream in the player.', apply: play }),
  command({ ...nativeOutput, id: 'library.preview', input: fileId, risk: 'read',
    description: 'Load a preview in the native Library viewer.', apply: (input) => preview(libraryItem({ library, ...input })) }),
  command({ ...nativeOutput, id: 'library.getLocal', input: fileId, risk: 'read',
    description: 'Read a local Library item for the renderer.', apply: (input) => library.get(input) ?? null }),
  command({ ...nativeOutput, id: 'library.text', input: fileId, risk: 'read',
    description: 'Load text in the Library viewer.', apply: async ({ id }) => {
      const item = libraryItem({ library, id });
      const { name, mime, size, tags } = item;
      const excerpt = ocrExcerpt({ scan, id, maxChars: 120_000 }) ?? await readText(item);
      return { name, mime, size, tags, ...(excerpt ?? { text: '', truncated: false, detail: 'No text excerpt is available for this file.' }) };
    } }),
  command({ ...nativeOutput, id: 'library.listLocal', input: z.strictObject({ filter }), risk: 'read',
    description: 'List all local Library items for the renderer.', apply: (input) => library.list(input.filter) })];
}

export function libraryRendererCommands<C extends Caller>(ports: Ports<C>) {
  return [...libraryLinks(ports), ...libraryEdits(ports), ...libraryNative(ports), ...scanCommands(ports)];
}
