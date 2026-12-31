import { revisionBinding, CommandRefusal, namedReview } from '@difm/commands';
import { defineCommand, jsonOutput, type ApprovalPreview, type Caller } from '@difm/commands';
import { z } from 'zod';
import { maxLibraryImportFiles, fieldsSchema, pageNumber, pageRange, reviewSubmission, scanEngine, tableSchema, type LibraryImport, type LibraryPreview } from '@difm/contracts';
import { libraryItem, libraryLinkKinds, type Library, type LibraryItem } from '../core/index.js';
import type { MediaEdits } from '../core/media-port.js';
import type { ScanCommands } from '../core/scan/commands.js';
import { librarySearch, libraryTags } from '../core/schemas.js';
import { ocrExcerpt } from '../core/scan/excerpt.js';
import { nativeOutput, type LibraryAccess } from './native.js';
import { visibleItem } from './library.js';
import { scanCommands } from './scan.js';
import { imageEditApproval } from './media-approval.js';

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
  z.strictObject({ type: z.literal('mediaReview'), id, previewId: z.uuid(), accept: z.boolean() }),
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
const drop = z.strictObject({ filePaths: z.array(z.string().min(1).max(32_768)).min(1).max(maxLibraryImportFiles), taskId });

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

const unlinkCopy = { title: 'Remove this link?', summary: 'Detaches the file from what it is linked to. The file itself is kept.', actionVerb: 'Remove link' };

function allowed<C extends Caller>({ library, id, caller, access }: { library: Library; id: string; caller: C; access: LibraryAccess<C> }) {
  caller.signal?.throwIfAborted();
  if (caller.actor === 'user') return libraryItem({ id, library });
  const { approved, interactive } = access(caller);
  return visibleItem({ library, reference: 'LIB:' + id, chatId: caller.scope, approved, interactive });
}

const fileId = z.strictObject({ id });

function libraryLinks<C extends Caller>({ library, validateTask, access }: Ports<C>) {
  const command = defineCommand<C>();
  const linkInput = fileId.extend({ link: targetLink });
  const itemLinks = (input: z.output<typeof fileId>, caller: C) => {
    allowed({ library, ...input, caller, access });
    return library.links(input);
  };
  return [command({ output: jsonOutput, id: 'library.linkTask', description: 'Link a visible Library item to an available task.\nUse when: associating a Library file by UUID with a specific task.\nDon\'t use when: linking by LIB: reference to a chat or plugin as well as a task (use library.link), or removing an existing link (use library.unlink).\nArguments: id is the Library item UUID; link must be `{ kind: "task", targetId }` where targetId is an available task ID.\nReturns: the updated link record from library.link.\nSide effects: writes a task link on the Library item; does not move or alter the file.\nFails when: CommandRefusal(\'INPUT\') if link.kind is not "task" or targetId is invalid, ToolInputError if the Library item is not visible to the caller, CommandRefusal(\'BUSY\') during undo.\nKeywords: attach file to task, link library item, connect document to task. Example requests: "attach this receipt to my Taxes task"; "link this file to the onboarding task".',
    input: linkInput, risk: 'local-reversible', background: true, apply: (input, caller) => {
      if (input.link.kind !== 'task') throw new CommandRefusal('INPUT', 'Choose a task to attach this item to.');
      return library.link({ ...input, authorize: () => {
        allowed({ library, ...input, caller, access });
        validateTask({ id: input.link.targetId, actor: caller.actor });
      } });
    } }),
  command({ output: jsonOutput, id: 'library.unlink', approvalCopy: unlinkCopy, description: 'Remove an existing link between a Library item and a task, chat, or plugin.\nUse when: detaching a Library item from a linked task or other target.\nDon\'t use when: adding a task link (use library.linkTask or library.link) or deleting the Library item itself (use library.delete).\nArguments: id is the Library item UUID; link is `{ kind, targetId }` matching an existing link from library.links.\nReturns: the unlink result from library.unlink.\nSide effects: removes the specified link (destructive for agent callers, requiring owner approval); does not delete the Library item or target.\nFails when: CommandRefusal(\'INPUT\') if links changed during review or input is invalid, ToolInputError if the item is not visible to the caller, CommandApprovalError if declined/cancelled, CommandRefusal(\'CHANGED\') if approval binding changed, CommandRefusal(\'BUSY\') during undo.\nKeywords: unlink file, detach from task, remove file link. Example requests: "unlink this invoice from that task"; "remove the link between this file and the project".',
    risk: 'local-reversible', background: true, input: linkInput,
    riskFor: (_, { actor }) => actor === 'agent' ? 'destructive' : 'local-reversible',
    approvalBinding: revisionBinding('1', 'library.unlink', linkInput, (input, caller) => JSON.stringify(itemLinks(input, caller))),
    approval: (input, caller) => namedReview(unlinkCopy, { kind: 'File', id: input.id, name: allowed({ library, ...input, caller, access }).name,
      rows: [{ label: 'Linked to', value: `${input.link.kind} ${input.link.targetId}` }] }),
    apply: (input, caller) => {
      if (caller.actor === 'user') return library.unlink(input);
      const expected = JSON.stringify(itemLinks(input, caller));
      return library.unlink({ ...input, authorize: () => {
        if (JSON.stringify(itemLinks(input, caller)) !== expected) throw new CommandRefusal('INPUT', 'The Library links changed. Review the current links.');
      } });
    } }),
  command({ output: jsonOutput, id: 'library.links', description: 'List all task, chat, and plugin links attached to a Library item.\nUse when: checking what tasks, chats, or plugins reference a Library item before linking or unlinking.\nDon\'t use when: searching for Library items themselves (use library.search or library.listLocal).\nArguments: id is the Library item UUID.\nReturns: an array of `{ kind, targetId }` link entries for the item.\nSide effects: none (read-only).\nFails when: CommandRefusal(\'INPUT\') if id is not a valid UUID; ToolInputError if the item is not visible to an agent caller.\nKeywords: list file links, see attached tasks, item connections. Example requests: "which tasks is this file linked to?"; "show all links on this document".',
    risk: 'read', background: true, input: fileId, apply: itemLinks })];
}

function libraryEdits<C extends Caller>({ library, moveToTrash, reviewTrash, access }: Ports<C>) {
  const command = defineCommand<C>();
  return [command({ output: jsonOutput, id: 'library.delete', approvalCopy: { title: 'Delete this file?', summary: 'Removes this file from Library.', actionVerb: 'Delete' }, description: 'Move a Library file, document, spreadsheet, slide deck, or media item to Trash.\nUse when: deleting a Library item by its UUID (with chat approval).\nDon\'t use when: deleting items by Folders item key across apps (use files.delete) or only removing a folder reference (use files.item.remove).\nArguments: id is the Library item UUID.\nReturns: `true` when the item has been moved to Trash.\nSide effects: moves the Library item to Trash (destructive, requiring owner approval); recoverable from Trash.\nFails when: CommandRefusal(\'INPUT\') on invalid UUID, ToolInputError if the item is not visible to the caller, CommandApprovalError if declined/cancelled, CommandRefusal(\'CHANGED\') if the item changed before apply, CommandRefusal(\'BUSY\') during undo.\nKeywords: delete library file, trash media item, remove file. Example requests: "delete this Library file"; "move that old spreadsheet to Trash".',
    risk: 'destructive', input: fileId,
    approvalBinding: revisionBinding('1', 'library.delete', fileId, (input, caller) => JSON.stringify(allowed({ library, ...input, caller, access }))),
    approval: (input, caller) => reviewTrash(allowed({ library, ...input, caller, access }).name),
    apply: (input, caller) => {
      allowed({ library, ...input, caller, access });
      moveToTrash(input.id, caller);
      return true;
    } }),
  command({ output: jsonOutput, id: 'library.tags', description: 'Replace all tags on a Library item.\nUse when: setting or clearing the full tag list on a Library item by UUID.\nDon\'t use when: adding or removing a single label by Folders item key (use files.label.add or files.label.remove).\nArguments: id is the Library item UUID; tags is the complete replacement array of tag strings.\nReturns: the updated tag result from library.tags.\nSide effects: overwrites the item\'s tags in Library; does not rename, move, or alter file bytes.\nFails when: CommandRefusal(\'INPUT\') if id or tags fail validation, ToolInputError if the item is not visible to an agent caller, CommandRefusal(\'BUSY\') during undo.\nKeywords: tag library file, replace item tags, clear library tags. Example requests: "tag this file with Taxes and 2026"; "replace the tags on this Library item".',
    risk: 'local-reversible', background: true, input: fileId.extend({ tags: libraryTags }),
    apply: (input, caller) => library.tags({ ...input, authorize: () => { allowed({ library, ...input, caller, access }); } }) }),
  command({ output: jsonOutput, id: 'library.share', description: 'Toggle whether a Library item is shared with chat from the renderer UI.\nUse when: the user clicks share/private on a Library item in the UI.\nDon\'t use when: changing sharing from an agent chat turn — use files.share instead (this command is uiOnly).\nArguments: id is the Library item UUID; shared is true to share with chat or false to keep private.\nReturns: the updated Library item sharing state.\nSide effects: updates the item\'s shared flag in Library; does not modify file bytes.\nFails when: CommandRefusal(\'HUMAN_REQUIRED\') when called by an agent, CommandRefusal(\'INPUT\') on invalid id/shared, CommandRefusal(\'BUSY\') during undo.\nKeywords: share library item, chat visibility, private file toggle. Example requests: "share this item with chat"; "make this Library file private".',
    risk: 'local-reversible', uiOnly: true, input: fileId.extend({ shared: z.boolean() }), apply: library.share })];
}

function reviewMedia<C extends Caller>({ library, access, mediaEdits }: Ports<C>) {
  const command = defineCommand<C>();
  const reviewInput = fileId.extend({ previewId: z.uuid(), accept: z.boolean() });
  const authorize = ({ id }: { id: string }, caller: C) => allowed({ library, id, caller, access });
  return command({ id: 'library.mediaReview', approvalCopy: { title: 'Apply this image edit?', summary: 'Replaces the image with the edited version. You can undo the edit.', actionVerb: 'Apply edit' }, output: jsonOutput, input: reviewInput,
    inputSchema: z.toJSONSchema(reviewInput.extend({ accept: z.literal(true) }), { io: 'input' }),
    risk: 'local-reversible', agentNeedsPerson: true,
    description: 'Apply a pending edit to a visible Library image after the owner confirms.\nUse when: the user asks to apply a preview created by media.crop, media.rename, or another media edit command.\nDon\'t use when: staging a change or undoing one; use media.<op> or media.undo.\nArguments: id (Library image UUID), previewId (UUID from the edit command, or pendingPreviewId from media.read), and accept (true).\nReturns: null on success.\nSide effects: Commits the reviewed image edit. Use media.undo to restore the previous revision.\nFails when: the image is no longer visible, the preview changed or expired, or the owner declines.\nKeywords: apply image edit, confirm crop, save photo change. Examples: "Apply the crop I just previewed."',
    approvalBinding: revisionBinding('1', 'library.mediaReview', reviewInput, (args, caller) => JSON.stringify(authorize(args, caller))),
    approval: (args, caller) => imageEditApproval({ item: authorize(args, caller), previewId: args.previewId, mediaEdits }),
    apply: (args, caller) => {
      if (caller.actor === 'agent' && !args.accept) throw new CommandRefusal('INPUT', 'Pass accept: true to apply a preview.');
      authorize(args, caller);
      return mediaEdits.review(args.id, args.previewId, args.accept, () => { authorize(args, caller); });
    },
  });
}

function libraryNative<C extends Caller>({ library, preview, play, readText, scan, actions, mediaEdits: media }: Ports<C>) {
  const command = defineCommand<C>();
  return [command({ ...nativeOutput, id: 'library.mediaState', input: fileId, risk: 'read',
    description: 'Inspect the current editing state and revision metadata of a Media Library item.\nUse when: loading a Media item\'s active edits, pending proposal, or revision info in the Media viewer.\nDon\'t use when: inspecting a non-media file\'s metadata (use files.get or library.getLocal).\nArguments: id is the Media Library item UUID.\nReturns: native Media inspection state from media.inspect(id).\nSide effects: none (read-only).\nFails when: CommandRefusal(\'INPUT\') if id is not a valid UUID or the media item is unavailable.\nKeywords: inspect media, image edit state, photo revision. Example requests: "check the edit state of this photo"; "inspect the current media item".', apply: ({ id }) => media.inspect(id) }),
  command({ ...nativeOutput, id: 'library.mediaUndo', input: fileId.extend({ revision: z.string().regex(/^[a-f0-9]{64}$/u) }), risk: 'local-reversible',
    description: 'Undo an applied image edit on a Media item by its revision hash.\nUse when: reverting a Media item\'s current image edit back to the prior state.\nDon\'t use when: rejecting an unapplied proposal (use library.mediaReview) or inspecting current media state (use library.mediaState).\nArguments: id is the Media item UUID; revision is the 64-character lowercase hex SHA revision from library.mediaState.\nReturns: native undo result from media.undo(id, revision).\nSide effects: restores the previous image bytes/revision for the Media item.\nFails when: CommandRefusal(\'INPUT\') if id or 64-hex revision is invalid or stale; CommandRefusal(\'BUSY\') during undo.\nKeywords: undo image edit, revert photo, restore original picture. Example requests: "undo my last edit to this photo"; "revert this image back".', apply: ({ id, revision }) => media.undo(id, revision) }),
  command({ ...nativeOutput, id: 'library.pick', input: z.strictObject({ taskId }), risk: 'bulk',
    description: 'Open the native file picker so the user can select and import local files into Library.\nUse when: the user triggers a file-picker import in the UI, optionally linking imported files to a task.\nDon\'t use when: importing known file paths from chat (use files.import) or saving generated content (use library.import).\nArguments: optional taskId UUID to link imported items to that task.\nReturns: LibraryImport result describing the imported items.\nSide effects: copies user-selected files into Library and optionally links them to taskId; does not modify source files on disk.\nFails when: CommandRefusal(\'INPUT\') if taskId is not a valid UUID; CommandRefusal(\'BUSY\') during undo.\nKeywords: pick files, upload dialog, choose files to import. Example requests: "open the file picker to import files"; "select files from my computer to add to Library".', apply: actions.pick }),
  command({ ...nativeOutput, id: 'library.drop', input: drop, risk: 'bulk',
    description: 'Import local files dragged and dropped by the user into Library.\nUse when: handling a drag-and-drop file import from the renderer, optionally linked to a task.\nDon\'t use when: opening a file picker dialog (use library.pick) or importing agent-requested paths with approval (use files.import).\nArguments: filePaths is an array of 1–40 local file path strings; optional taskId UUID links imported items to that task.\nReturns: LibraryImport result for the imported items.\nSide effects: copies dropped files into Library and optionally links them to taskId; does not move or delete originals on disk.\nFails when: CommandRefusal(\'INPUT\') if filePaths is empty/over 40 or taskId is invalid; CommandRefusal(\'BUSY\') during undo.\nKeywords: drop files, drag and drop upload, import dropped files. Example requests: "import these dropped files into Library"; "add the files I dragged onto this task".', apply: actions.drop }),
  command({ ...nativeOutput, id: 'library.export', input: fileId, risk: 'external',
    approvalBinding: revisionBinding('1', 'library.export', fileId, ({ id }) => JSON.stringify(library.get({ id }) ?? null)),
    description: 'Save a copy of a Library item to a local folder chosen by the user.\nUse when: exporting a Library item by UUID to a user-selected disk destination.\nDon\'t use when: downloading by Folders item key to Downloads from chat (use files.download) or exporting an edited PDF copy (use pdf.export).\nArguments: id is the Library item UUID.\nReturns: boolean indicating whether the file was saved.\nSide effects: writes a copy of the Library item to disk (external risk, approval-bound to current item metadata); does not alter the Library original.\nFails when: CommandRefusal(\'INPUT\') on invalid UUID, CommandApprovalError if declined/cancelled, CommandRefusal(\'CHANGED\') if item changed before apply, CommandRefusal(\'BUSY\') during undo.\nKeywords: export library file, save copy to disk, download item. Example requests: "export this file to my desktop"; "save a copy of this Library item to a folder".', apply: actions.export }),
  command({ ...nativeOutput, id: 'library.play', input: fileId, risk: 'read',
    description: 'Get a playable local media stream URL for a Library audio or video item.\nUse when: loading an audio or video Library item into the native media player.\nDon\'t use when: rendering a static image/document preview (use library.preview) or reading text (use library.text).\nArguments: id is the Library item UUID.\nReturns: a stream URL string for the media player.\nSide effects: none (read-only).\nFails when: CommandRefusal(\'INPUT\') if id is not a valid UUID or the item cannot be played.\nKeywords: play media, stream audio, play video file. Example requests: "play this audio recording"; "open this video in the player".', apply: play }),
  command({ ...nativeOutput, id: 'library.preview', input: fileId, risk: 'read',
    description: 'Load a preview payload for a Library item in the native Library viewer.\nUse when: rendering a Library item\'s preview by UUID inside the Library UI.\nDon\'t use when: previewing by Folders item key (use files.preview) or streaming audio/video (use library.play).\nArguments: id is the Library item UUID.\nReturns: a LibraryPreview object for the viewer.\nSide effects: none (read-only).\nFails when: CommandRefusal(\'INPUT\') if id is invalid or the Library item is unavailable.\nKeywords: library preview, view file thumbnail, render library item. Example requests: "preview this Library document"; "load a thumbnail for this file".', apply: (input) => preview(libraryItem({ library, ...input })) }),
  command({ ...nativeOutput, id: 'library.getLocal', input: fileId, risk: 'read',
    description: 'Read a single local Library item record by UUID for the renderer.\nUse when: the UI needs the full LibraryItem metadata for a known UUID.\nDon\'t use when: reading a Library item from chat by LIB: reference with excerpt text (use library.get) or reading across Folders item types (use files.get).\nArguments: id is the Library item UUID.\nReturns: the LibraryItem object, or `null` if not found.\nSide effects: none (read-only).\nFails when: CommandRefusal(\'INPUT\') if id is not a valid UUID.\nKeywords: get library item, local file metadata, read item record. Example requests: "load details for this Library file"; "fetch this local item\'s metadata".', apply: (input) => library.get(input) ?? null }),
  command({ ...nativeOutput, id: 'library.text', input: fileId, risk: 'read',
    description: 'Load up to 120,000 characters of OCR or extracted text for a Library item in the viewer.\nUse when: displaying readable text content for a Library item by UUID in the Library viewer.\nDon\'t use when: reading text in chat with visibility checks (use library.get or files.read) or running fresh OCR (use file.ocr).\nArguments: id is the Library item UUID.\nReturns: `{ name, mime, size, tags, text, truncated }` plus optional `detail` when no text excerpt is available.\nSide effects: none (read-only).\nFails when: CommandRefusal(\'INPUT\') if id is invalid or the Library item is unavailable.\nKeywords: load file text, view text excerpt, read document text. Example requests: "show the text of this Library file"; "load the extracted text for this document".', apply: async ({ id }) => {
      const item = libraryItem({ library, id });
      const { name, mime, size, tags } = item;
      const excerpt = ocrExcerpt({ scan, id, maxChars: 120_000 }) ?? await readText(item);
      return { name, mime, size, tags, ...(excerpt ?? { text: '', truncated: false, detail: 'No text excerpt is available for this file.' }) };
    } }),
  command({ ...nativeOutput, id: 'library.listLocal', input: z.strictObject({ filter }), risk: 'read',
    description: 'List local Library items matching a filter for the renderer.\nUse when: populating the Library UI list with search, tag, kind, link, limit, and offset filters.\nDon\'t use when: searching visible Library items and stickies from chat (use library.search) or browsing Folders (use files.list).\nArguments: filter object with optional librarySearch fields, optional link `{ kind, targetId }`, limit (1–100), and offset (>= 0).\nReturns: the paginated Library list result from library.list(input.filter).\nSide effects: none (read-only).\nFails when: CommandRefusal(\'INPUT\') if filter fields fail schema validation.\nKeywords: list library files, browse local library, filter library items. Example requests: "list all files in my Library"; "show Library items linked to this task".', apply: (input) => library.list(input.filter) })];
}

export function libraryRendererCommands<C extends Caller>(ports: Ports<C>) {
  return [...libraryLinks(ports), ...libraryEdits(ports), reviewMedia(ports), ...libraryNative(ports), ...scanCommands(ports)];
}
