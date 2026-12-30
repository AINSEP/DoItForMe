import { CommandRefusal } from '@difm/commands';
import { ToolInputError } from '@jini-ai/core';
import { createDocCommands, OfficeError, readFormatting, type DocPort, type DocSnapshot, type EditorTarget, type LiveDocRequest } from '@jini-ai/office/docs';
import { recordedInverse, withCommandUndo, type Caller, type Command } from '@difm/commands';
import { editorAddress, editorRevision, embeddedPatch, officeHref, operationError, officeTarget as target, parseOfficeTarget,
  type AssistantContext, type AssistantObject, type ChatRunCaller, type DocumentContent, type EditorAddress, type EditorDownload, type EditorSnapshot,
  type EmbeddedPatch, type ImageUrlResult, type LibraryItem, type OfficeSession } from '@difm/contracts';
import { z } from 'zod';
import { newRows } from '../../core/sheet-rows.ts';
import type { EmbeddedEditors } from '../../adapters/views/embedded.ts';
import type { ViewStore } from '../../adapters/views/store.ts';
import type { readDocument } from '../../adapters/views/embedded-documents.ts';
import { activeLiveDocument, isLiveDocumentPatch, readLiveDocument, updateLiveDocument,
  type PatchLiveDocument, type RequestLiveDocument, type SaveLiveDocument } from './live-document.ts';

type EmbeddedRunScope = {
  libraryChatId?: string; activeOfficeId?: string; activeViewId?: string; assistantContext?: AssistantContext;
  liveDocument?: RequestLiveDocument; saveLiveDocument?: SaveLiveDocument;
};
export type Ports = {
  editors: EmbeddedEditors; store: Pick<ViewStore, 'get'>; officeSession: OfficeSession<AbortSignal>;
  scopeForRun: (runId: string) => EmbeddedRunScope | undefined;
  patchDocument: PatchLiveDocument;
  readDocument: typeof readDocument;
  scopedCommand<S extends z.ZodType>(spec: {
    id: string; description: string; input: S; risk: 'read' | 'local-reversible' | 'bulk';
    example?: z.input<S>; inverse?: typeof recordedInverse;
    run(input: { data: z.output<S>; runId: string; signal: AbortSignal }): unknown;
  }): Command<ChatRunCaller>;
};
/** What applying an edit needs; the assistant's image command supplies these without a tool registration. */
type EditPorts = Omit<Ports, 'scopedCommand' | 'readDocument'>;

// Legacy persisted suggestions lack an author field. Track only batches started from
// a clean revision by this exact run, so Save cannot accept an earlier pending batch.
const pendingByRun = new WeakMap<EmbeddedRunScope, Map<string, number>>();

function recordPending(scope: EmbeddedRunScope, key: string, before: EditorSnapshot, after: EditorSnapshot) {
  const pending = pendingByRun.get(scope) ?? new Map<string, number>();
  if (after.pending && (!before.pending || pending.get(key) === before.revision)) pending.set(key, after.revision);
  else pending.delete(key);
  pendingByRun.set(scope, pending);
}

type Kind = EditorSnapshot['kind'];
const suggestionStatus = (pending: number) => ({
  pending,
  ...(pending ? { message: 'Suggestions are pending owner approval. Export is blocked until the owner reviews them.' } : {}),
});
const versioned = target.extend({ revision: editorRevision });


type Target = z.output<typeof target>;
type EditorPorts = Pick<Ports, 'editors' | 'store'>;
type EditorContext = { chat?: string; officeId?: string; viewId?: string; active?: AssistantObject };

function resolveOfficeId(ports: EditorPorts, context: EditorContext, target: ReturnType<typeof parseOfficeTarget>, selected?: { id: string; node?: string }) {
  const { id, node, explicitOffice } = target;
  if (node) return;
  if (id) return explicitOffice || ports.editors.findOfficeItem(id) ? id : undefined;
  if (!selected?.node) return context.officeId ?? selected?.id;
}

function pageTarget(ports: EditorPorts, { id, node, chat, kind }: { id?: string; node?: string; chat: string; kind: Kind }) {
  if (!id) throw new CommandRefusal('INPUT', `No ${kind === 'Document' ? 'doc' : 'sheet'} is open. Pass officeId from ${kind === 'Document' ? 'doc' : 'sheet'}.list, or a page ID from page.list.`);
  const record = ports.store.get({ id });
  if (!record.view.saved && record.conversationId !== chat) throw new CommandRefusal('INPUT', 'This page is unavailable in this chat.');
  return { id, node: selectNode(record.view.spec.nodes, kind, node) };
}

function resolveAddress(ports: EditorPorts, context: EditorContext, input: Target, kind: Kind) {
  const { chat, active } = context;
  if (!chat) throw new CommandRefusal('INPUT', 'Embedded editors require an active chat.');
  const selected = active?.kind === (kind === 'Document' ? 'doc' : 'sheet') ? active : undefined;
  const parsed = parseOfficeTarget(input);
  const officeId = resolveOfficeId(ports, context, parsed, selected);
  if (officeId) return officeAddress(ports, officeId, kind);
  const id = parsed.id ?? selected?.id ?? context.viewId;
  const node = parsed.node ?? contextualNode(active, id, kind);
  return pageTarget(ports, { id, node, chat, kind });
}

export function address(ports: EditPorts, runId: string, input: Target, kind: Kind) {
  return resolveAddress(ports, editorContext(ports.scopeForRun(runId)), input, kind);
}

function contextualNode(active: AssistantObject | undefined, id: string | undefined, kind: Kind) {
  if (!active || active.id !== id) return;
  if (active.kind === (kind === 'Document' ? 'doc' : 'sheet') && 'node' in active) return active.node;
}

function officeAddress(ports: EditorPorts, id: string, kind: Kind) {
  const item = ports.editors.officeItem(id);
  if (item.kind !== kind || item.trashed) throw new CommandRefusal('INPUT', `Choose an active Office ${kind}.`);
  return { id, node: undefined };
}

function selectNode(items: { id: string; component: string }[], kind: Kind, selected?: string) {
  const nodes = items.filter(({ component }) => component === kind);
  const node = selected ?? (nodes.length === 1 ? nodes[0]?.id : undefined);
  if (!node || !nodes.some(({ id: candidate }) => candidate === node)) {
    throw new CommandRefusal('INPUT', nodes.length ? `Choose a ${kind} node: ${nodes.map(({ id }) => id).join(', ')}.` : `This page has no ${kind} component.`);
  }
  return node;
}

function liveFor(scope: EmbeddedRunScope | undefined, address: z.output<typeof editorAddress>, snapshot: EditorSnapshot) {
  if (snapshot.kind !== 'Document' || snapshot.pending) return;
  return activeLiveDocument({ request: scope?.liveDocument, address,
    active: scope?.assistantContext?.object, officeId: scope?.activeOfficeId });
}

type EditCommandId = Exclude<Extract<EmbeddedPatch['op'], `doc.${string}`>,
  'doc.edit' | 'doc.import' | 'doc.insert_image'> | 'doc.undo' | 'sheet.add_rows';

const rowImport = z.strictObject({
  keyColumns: z.array(z.number().int().min(1).max(100)).min(1).max(5).optional()
    .describe('1-based columns that together identify a row; rows whose key is already there are skipped.'),
  preview: z.boolean().optional().describe('Report what would be appended without writing.'),
});

/** Previews and batches with nothing new finish without a write, so a retry never duplicates rows. */
function planImport(current: EditorSnapshot, patch: EmbeddedPatch, { keyColumns, preview }: z.output<typeof rowImport>) {
  const asked = keyColumns !== undefined || preview === true;
  if (patch.op !== 'sheet.add_rows' || current.kind !== 'Spreadsheet' || !asked) return { patch, report: {}, done: false };
  const { worksheets } = current.workbook;
  const tab = patch.sheet ? worksheets.find(({ name }) => name === patch.sheet) : worksheets[0];
  if (!tab) throw new CommandRefusal('INPUT', 'Choose an existing worksheet.');
  const planned = newRows(tab, patch.values, keyColumns);
  if (typeof planned === 'string') throw new CommandRefusal('INPUT', planned);
  const report = { addedRows: preview ? 0 : planned.fresh.length, newRows: planned.fresh.length, skippedRows: planned.skippedRows };
  return { patch: { ...patch, values: planned.fresh }, report, done: preview === true || planned.fresh.length === 0 };
}

type EditRequest = { kind: Kind; id: string; data: unknown; runId: string; signal: AbortSignal };

export async function applyEdit(ports: EditPorts, { kind, id, data, runId, signal }: EditRequest) {
  const parsed = versioned.passthrough().parse(data);
  const { id: page, node, officeId, revision, keyColumns, preview, ...fields } = parsed as typeof parsed & z.output<typeof rowImport>;
  const selected = address(ports, runId, { id: page, node, officeId }, kind);
  const { block, snapshot: current } = await ports.editors.open(selected);
  const requested = embeddedPatch.parse({ ...sheetDefaults(ports, runId, selected, id), ...fields, op: id });
  const { patch, report, done } = planImport(current, requested, { keyColumns, preview });
  if (done) return { ...replyTarget(selected), revision: current.revision, ...report };
  const scope = ports.scopeForRun(runId);
  const live = liveFor(scope, selected, current);
  if (scope && live && isLiveDocumentPatch(patch)) {
    const draft = await readLiveDocument(live, selected, signal);
    if (draft.storedRevision !== current.revision) throw changedDocument();
    const next = await updateLiveDocument({ patchDocument: ports.patchDocument, request: live, address: selected, revision, patch, signal, live: draft });
    ports.officeSession.recordDraft(scope, selected, draft, next);
    return { ...replyTarget(selected), revision: next.revision, savedRevision: next.storedRevision, pending: 0, undoable: true, unsaved: next.dirty };
  }
  const snapshot = await ports.editors.execute({ address: selected, revision, patch, ai: true,
    validate: () => { address(ports, runId, selected.node ? selected : { officeId: selected.id }, kind); } });
  if (scope && current.kind === 'Document') recordPending(scope, block.key, current, snapshot);
  const result = { ...replyTarget(selected), revision: snapshot.revision, ...suggestionStatus(snapshot.pending), undoable: snapshot.canUndo, ...report };
  if (id === 'undo' || snapshot.revision === revision) return result;
  return withCommandUndo(result, async () => {
    const current = await ports.editors.open(selected);
    await ports.editors.execute({ address: selected, revision: current.snapshot.revision,
      patch: { op: 'undo' }, undoRevision: snapshot.revision, undoResource: block.key });
  });
}

export function embeddedEdits(ports: Ports, kind: Kind) {
  const schemas = new Map<string, z.ZodObject>(embeddedPatch.options.map((schema) => [schema.shape.op.value, schema]));
  return (toolId: EditCommandId, description: string) => {
    const id = toolId === 'doc.undo' ? 'undo' : toolId;
    const base = schemas.get(id)!.omit({ op: true }).extend(versioned.shape);
    const range = base.shape['range'];
    const located = range ? base.extend({ range: range.optional() }) : base;
    const schema = id === 'sheet.add_rows' ? located.extend(rowImport.shape) : located;
    return ports.scopedCommand({ id: toolId, description, input: schema, inverse: id === 'undo' ? undefined : recordedInverse, risk: 'local-reversible',
      run: ({ data, runId, signal }) => toolId === 'doc.undo'
        ? undoDocument(ports, versioned.parse(data), runId, signal)
        : applyEdit(ports, { kind, id, data, runId, signal }) });
  };
}

const imageRefusals = {
  https: 'Use an https image address.',
  private: 'That address is not a public one.',
  size: 'The image is larger than 2 MB.',
  type: 'That address is not a PNG, JPEG, GIF or WebP image.',
  unreachable: 'The image address could not be reached.',
};
type ImageInsert = z.output<typeof target> & { revision: number; url: string; afterSection?: number };
type ImageInsertPorts = Omit<EditPorts, 'scopeForRun'> & {
  readImage: (input: { url: string; signal: AbortSignal }) => Promise<ImageUrlResult>;
};

/** The assistant's image edit: fetch through the guarded reader, then apply it like any other Doc edit. */
export async function insertDocumentImage(ports: ImageInsertPorts, { url, ...data }: ImageInsert, scope: EmbeddedRunScope | undefined, signal: AbortSignal) {
  const result = await ports.readImage({ url, signal });
  if ('problem' in result) throw new CommandRefusal('INPUT', imageRefusals[result.problem]);
  return applyEdit({ ...ports, scopeForRun: () => scope },
    { kind: 'Document', id: 'doc.insert_image', data: { ...data, image: result.image }, runId: '', signal });
}

function liveUndoRequest(ports: Ports, scope: EmbeddedRunScope | undefined, selected: EditorAddress): LiveDocRequest | undefined {
  const request = activeLiveDocument({ request: scope?.liveDocument, address: selected,
    active: scope?.assistantContext?.object, officeId: scope?.activeOfficeId });
  if (!request) return;
  return async (operation, signal) => {
    if (operation.type === 'read') return readLiveDocument(request, selected, signal);
    if (operation.type !== 'save' || !scope?.saveLiveDocument) return;
    const saved = await scope.saveLiveDocument({ ...operation, address: selected }, signal);
    const { snapshot } = await ports.editors.open(selected);
    if (snapshot.kind !== 'Document' || snapshot.revision !== saved || snapshot.pending) throw changedDocument();
    return { html: snapshot.html, revision: operation.revision ?? saved, storedRevision: saved, dirty: false };
  };
}

function undoSnapshot(snapshot: EditorSnapshot, target: EditorTarget): DocSnapshot {
  if (snapshot.kind !== 'Document') throw new CommandRefusal('INPUT', 'The editor changed.');
  return {
    ...snapshot, target,
    // The app tracks accepted content by history entry. Jini undo needs only the current revision.
    get acceptedRevision(): never { throw new Error('The undo host does not expose an accepted revision.'); },
  };
}

/** Undo works on saved steps, so an open document's unsaved changes are saved before it, and only if this run made them. */
async function undoDocument(ports: Ports, input: z.output<typeof versioned>, runId: string, signal: AbortSignal) {
  const scope = ports.scopeForRun(runId);
  const selected = address(ports, runId, input, 'Document');
  const validate = () => { address(ports, runId, targetFor(selected), 'Document'); };
  const target = { ref: selected.id, ...(selected.node && { node: selected.node }) } as EditorTarget;
  const unsupported = async () => { throw new Error('This Office host only runs doc.undo.'); };
  const docs: DocPort = {
    open: async () => {
      const { snapshot } = await ports.editors.open(selected);
      validate();
      return undoSnapshot(snapshot, target);
    },
    undo: async ({ expectedRevision }) => {
      const { block, snapshot: before } = await ports.editors.open(selected);
      const snapshot = await ports.editors.execute({
        address: selected, revision: expectedRevision, patch: { op: 'undo' }, ai: true, validate,
      });
      if (scope) recordPending(scope, block.key, before, snapshot);
      return undoSnapshot(snapshot, target);
    },
    create: unsupported, read: unsupported, edit: unsupported, accept: unsupported,
    save: unsupported, importFile: unsupported, export: unsupported,
  };
  const commands = createDocCommands({
    docs,
    resolve: () => target,
    live: () => liveUndoRequest(ports, scope, selected),
    ownsDraft: (_, draft) => {
      if (scope?.saveLiveDocument && ports.officeSession.ownsDraft(scope, selected, draft)) return true;
      throw new CommandRefusal('INPUT', 'This document has unsaved changes. Ask the owner to save them before undoing.');
    },
    publish: unsupported,
  });
  try {
    const result = await commands.undo(input, signal);
    return { ...result, ...suggestionStatus(result.pending) };
  } catch (error) {
    if (error instanceof OfficeError) throw new ToolInputError({ message: operationError({ error, fallback: 'Could not undo the document edit. Read its current revision and retry.' }) });
    throw error;
  }
}

async function open<EditorKind extends Kind>(ports: Ports, input: z.output<typeof target>, runId: string, kind: EditorKind) {
  const selected = address(ports, runId, input, kind);
  const { snapshot } = await ports.editors.open(selected);
  address(ports, runId, selected.node ? selected : { officeId: selected.id }, kind);
  if (snapshot.kind !== kind) throw new CommandRefusal('INPUT', 'The editor changed.');
  return { selected, snapshot: snapshot as Extract<EditorSnapshot, { kind: EditorKind }> };
}

function replyTarget({ id, node }: z.output<typeof editorAddress>) {
  return node ? { id, node } : { id, officeId: id };
}

type SheetSelection = Extract<AssistantObject, { kind: 'sheet' }>;

export function activeSheet(ports: EditPorts, runId: string, { id, node }: z.output<typeof editorAddress>): SheetSelection | undefined {
  const selection = ports.scopeForRun(runId)?.assistantContext?.object;
  if (selection?.kind === 'sheet' && selection.id === id && selection.node === node) return selection;
}

function sheetDefaults(ports: EditPorts, runId: string, address: z.output<typeof editorAddress>, op: string) {
  if (!op.startsWith('sheet.') || op === 'sheet.add_sheet' || op === 'sheet.recalc') return {};
  const selection = activeSheet(ports, runId, address);
  if (!selection) return {};
  return ['sheet.set_range', 'sheet.add_chart', 'sheet.format'].includes(op) ? { sheet: selection.sheet, range: selection.range } : { sheet: selection.sheet };
}

type DocumentReadInput = Target & { formatting?: boolean | undefined; section?: number | undefined };
type DocumentProjection = ReturnType<Ports['readDocument']>
  & Partial<Pick<ReturnType<typeof readFormatting>, 'formatting' | 'formattingTruncated'>>;
type DocumentReadReply = DocumentProjection & ReturnType<typeof replyTarget> & {
  revision: number; savedRevision: number; pending: number; unsaved?: boolean; message?: string;
};

function documentProjection(ports: Ports, content: DocumentContent,
  selection: Parameters<Ports['readDocument']>[1], input: DocumentReadInput): DocumentProjection {
  const text = ports.readDocument(content, selection);
  if (!input.formatting) return text;
  // The formatting entries have their own limit. Whole-document element metadata does not.
  const { formatting, formattingTruncated } = readFormatting(content, input.section);
  return { ...text, formatting, formattingTruncated };
}

export async function readOfficeDocument(ports: Ports, data: DocumentReadInput, runId: string, signal: AbortSignal): Promise<DocumentReadReply> {
  const { selected, snapshot } = await open(ports, data, runId, 'Document');
  const live = liveFor(ports.scopeForRun(runId), selected, snapshot);
  if (live) {
    const draft = await live({ address: selected, type: 'read' }, signal);
    if (draft) return { ...replyTarget(selected), revision: draft.revision, savedRevision: draft.storedRevision, unsaved: draft.dirty, pending: 0,
      ...documentProjection(ports, { kind: 'Document', html: draft.html }, draft.selection, data) };
  }
  const selection = ports.editors.selection(selected, snapshot.revision);
  return { ...replyTarget(selected), revision: snapshot.revision, savedRevision: snapshot.revision, ...suggestionStatus(snapshot.pending),
    ...documentProjection(ports, snapshot, selection, data) };
}

function editorContext(scope: EmbeddedRunScope | undefined): EditorContext {
  return { chat: scope?.libraryChatId, officeId: scope?.activeOfficeId, viewId: scope?.activeViewId, active: scope?.assistantContext?.object };
}

type DocumentPorts = EditorPorts & {
  officeSession: OfficeSession<AbortSignal>;
  saveExports(files: readonly EditorDownload[], options: { chatId?: string; signal: AbortSignal; validate(): void }): Promise<OfficeExport[]>;
};
type OfficeExport = { libraryId: string; name: string; reference: string; path: string };
type SaveInput = Target & { revision?: number };
type ExportInput = SaveInput & ({ format: 'docx' | 'pdf' } | { formats: ('docx' | 'pdf')[] });
type ImportInput = { mode: 'create'; sources: string[] } | { mode: 'append'; sources: string[]; target: Target & { revision: number } };
const changedDocument = () => new Error('The document changed. Read the current revision and retry saving.');

async function confirmDocumentSave(editors: EmbeddedEditors, selected: z.output<typeof editorAddress>, revision: number) {
  const { snapshot } = await editors.open(selected);
  if (snapshot.revision !== revision || snapshot.pending) throw changedDocument();
  const office = selected.node ? undefined : editors.officeItem(selected.id);
  return { ...replyTarget(selected), revision, saved: true as const, pending: 0 as const, ...(office && { title: office.title, route: officeHref(office) }) };
}

function requireOwnedSuggestions(scope: EmbeddedRunScope | undefined, key: string, snapshot: EditorSnapshot) {
  if (snapshot.pending && (!scope || pendingByRun.get(scope)?.get(key) !== snapshot.revision)) {
    throw new ToolInputError({ message: 'The owner must review existing pending suggestions in the editor before saving.' });
  }
}

export async function saveChatDocument(ports: EditorPorts, input: SaveInput, scope: EmbeddedRunScope | undefined, signal: AbortSignal) {
  const context = editorContext(scope);
  const selected = resolveAddress(ports, context, input, 'Document');
  const { editors } = ports;
  const { block, snapshot } = await editors.open(selected);
  requireOwnedSuggestions(scope, block.key, snapshot);
  const save = activeLiveDocument({ request: scope?.saveLiveDocument, address: selected, active: context.active, officeId: context.officeId });
  const expected = input.revision;
  if ((!save || snapshot.pending) && (expected ?? snapshot.revision) !== snapshot.revision) throw changedDocument();
  let revision = snapshot.revision;
  if (save) {
    revision = await save({ type: 'save', address: selected, storedRevision: revision,
      revision: snapshot.pending ? undefined : expected }, signal);
  } else if (snapshot.pending) {
    const accepted = await editors.execute({ address: selected, revision, patch: { op: 'accept' },
      validate: () => { resolveAddress(ports, context, targetFor(selected), 'Document'); } });
    revision = accepted.revision;
  }
  resolveAddress(ports, context, targetFor(selected), 'Document');
  return confirmDocumentSave(editors, selected, revision);
}

function targetFor(address: z.output<typeof editorAddress>) {
  return address.node ? address : { officeId: address.id };
}

export async function exportChatDocument(ports: DocumentPorts, input: ExportInput, scope: EmbeddedRunScope | undefined, signal: AbortSignal) {
  const context = editorContext(scope);
  const selected = resolveAddress(ports, context, input, 'Document');
  const { editors } = ports;
  const { snapshot } = await editors.open(selected);
  if (snapshot.pending) throw new ToolInputError({ message: 'The owner must review pending suggestions before exporting.' });
  const revision = await settledRevision(ports, selected, snapshot, input.revision ?? snapshot.revision, scope, signal);
  const formats = 'format' in input ? [input.format] : [...new Set(input.formats)];
  const exports = await Promise.all(formats.map((format) =>
    editors.exportFile({ ...selected, revision, format })));
  resolveAddress(ports, context, targetFor(selected), 'Document');
  const validate = () => {
    signal.throwIfAborted();
    for (const entry of exports) entry.validateRevision();
  };
  const files = await ports.saveExports(exports.map(({ file }) => file), { chatId: context.chat, signal, validate });
  return { revision, files, pendingSuggestions: 0 };
}

/** The stored revision to act on, after saving this run's own unsaved changes in the open editor. */
async function settledRevision(ports: EditorPorts & Pick<Ports, 'officeSession'>, address: z.output<typeof editorAddress>,
  snapshot: EditorSnapshot, revision: number, scope: EmbeddedRunScope | undefined, signal: AbortSignal) {
  const live = liveFor(scope, address, snapshot);
  if (!live || !scope) return revision;
  const draft = await readLiveDocument(live, address, signal);
  if (draft.storedRevision !== snapshot.revision) throw changedDocument();
  // An open editor counts its own revisions, and reads report that number.
  if (!draft.dirty) return revision === draft.revision ? snapshot.revision : revision;
  if (!scope.saveLiveDocument || !ports.officeSession.ownsDraft(scope, address, draft)) {
    throw new CommandRefusal('INPUT', 'This document has unsaved changes. Ask the owner to save them before exporting.');
  }
  if (revision !== snapshot.revision && revision !== draft.revision) throw changedDocument();
  const saved = await scope.saveLiveDocument({ type: 'save', address, storedRevision: draft.storedRevision, revision: draft.revision }, signal);
  await confirmDocumentSave(ports.editors, address, saved);
  return saved;
}

export async function importOfficeFiles(ports: EditorPorts, input: ImportInput, actor: Caller['actor'], scope: EmbeddedRunScope | undefined,
  requireSource: (reference: string) => LibraryItem) {
  const items = [...new Set(input.sources)].map(requireSource);
  if (input.mode === 'create') {
    const docs = await ports.editors.importDocuments(items);
    return { documents: Array.isArray(docs) ? docs.map((doc) => ({ ...doc, route: officeHref(doc) })) : [] };
  }
  const address = actor === 'user' ? editorAddress.parse({ id: input.target.id, node: input.target.node })
    : resolveAddress(ports, editorContext(scope), input.target, 'Document');
  const saved = await ports.editors.importDocuments(items, { address, revision: input.target.revision });
  if (Array.isArray(saved)) throw new CommandRefusal('INPUT', 'The document changed. Read the current revision and retry saving.');
  return { id: address.id, revision: saved.revision, title: saved.title, imported: items.length };
}

export async function saveLocalDocument(ports: EditorPorts, { id, node, revision, html, review }: EditorAddress & { revision: number; html: string; review?: boolean }) {
  const result = await ports.editors.execute({ address: { id, node }, revision, patch: { op: 'doc.edit', html, review } });
  if (result.kind !== 'Document') throw changedDocument();
  return result;
}
