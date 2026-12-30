import { createNodeSheetCodec } from '@difm/sheets/node';
import { ToolInputError } from '@jini-ai/core';
import { StaleInverseError } from '@difm/commands';
import type { LibraryItem, Note, OfficeItem, OfficeKind } from '@difm/contracts';
import { bindEditorStore, type EditorStore } from './embedded-store.ts';
import { exportWorkbook, needsOriginalLayout, patchWorkbook } from './embedded-sheets.ts';
import { recalculateInWorker } from './workbook-recalculation.ts';
import { cleanDocument, fromMarkdown, importDocx, patchDocument, toMarkdown } from './embedded-documents.ts';
import { exportDocument } from './embedded-exports.ts';
import type { ViewFailure } from '../../core/ports.ts';
import type { OfficeCommand, OfficeDocumentsPort } from '@difm/contracts';
import type { Worksheet } from '@difm/sheets';
import type { DatabaseSync } from 'node:sqlite';
import type { ViewStore } from './store.ts';
import { libraryFileHref } from '@difm/contracts/files';
import { viewCatalog } from '@difm/contracts';
import type { EditorAddress, EditorDownload, EditorSelection, EmbeddedContent, WorkbookContent, WorkbookReveal, EmbeddedPatch, embeddedCommand } from '@difm/contracts';
import type { ViewNode } from '@difm/contracts';
import type { z } from 'zod';
export type EditorBlock = { key: string; component: OfficeKind; title: string; reference?: string };

type OfficeCatalog = {
  block(id: string): EditorBlock;
  ensure(block: EditorBlock): OfficeItem;
  get(id: string): OfficeItem;
  find(id: string): OfficeItem | undefined;
  touch(key: string): void;
  request(command: OfficeCommand, read: (id: string) => Promise<{ content: EmbeddedContent; pending: number }>): Promise<OfficeItem | OfficeItem[]>;
  createDocument(title: string, markdown: string, quickNote?: boolean): OfficeItem;
};

type DocumentFiles = {
  read(item: LibraryItem & { limit: number }): Promise<Uint8Array>;
  validateDocx(input: { bytes: Buffer }): Promise<void>;
};

type Sources = {
  files: DocumentFiles;
  findLibraryItem(id: string): LibraryItem | undefined;
  requireLibraryItem(id: string): LibraryItem;
  officeDocuments: OfficeDocumentsPort<Worksheet, WorkbookContent['workbook']>;
  notes: {
    get(id: string): Note;
    update(input: Omit<Note, 'updatedAt'>): { revision: number };
    changed(): void;
    text(id: string): { body: string; format: string };
    image(id: string): string | undefined;
  };
};
type Ports = Sources & {
  db: DatabaseSync;
  store: Pick<ViewStore, 'get' | 'list'>;
  changed: () => void;
  bindOfficeCatalog(input: {
    engine: Pick<EditorStore, 'open'>;
    toMarkdown: typeof toMarkdown;
    fromMarkdown: typeof fromMarkdown;
    emptySpreadsheet(): WorkbookContent;
  }): OfficeCatalog;
};
type EditorExport = Extract<z.infer<typeof embeddedCommand>, { type: 'editorExport' }>;
type Request = Exclude<z.infer<typeof embeddedCommand>, EditorExport>;
type Block = EditorBlock;

function location(node: ViewNode, address: EditorAddress): Block {
  if (node.component !== 'Spreadsheet' && node.component !== 'Document') throw new Error('Choose a Spreadsheet or Document component.');
  const component = node.component;
  const props = viewCatalog[component].parse(node.props);
  const reference = props.reference;
  return { component, reference, title: props.title ?? node.label ?? component,
    key: reference ? `${component}:${reference}` : `${address.id}/${address.node}` };
}

function loadBlock(sources: Sources, block: Block): Promise<EmbeddedContent> {
  return block.component === 'Spreadsheet'
    ? loadWorkbook(sources, block)
    : loadDocument(sources, block);
}

const blankWorkbook = (port: Sources['officeDocuments']): WorkbookContent => ({
  kind: 'Spreadsheet', workbook: { format: 'xlsx', worksheets: [port.emptyWorksheet()] }, charts: [],
});

async function loadWorkbook({ officeDocuments }: Sources, { reference }: Block): Promise<EmbeddedContent> {
  if (!reference) return blankWorkbook(officeDocuments);
  const workbook = await officeDocuments.openWorkbook({ id: reference.slice(4) });
  return { kind: 'Spreadsheet', workbook, charts: [] };
}

async function loadDocument({ notes, requireLibraryItem, files }: Sources, { reference }: Block): Promise<EmbeddedContent> {
  if (!reference) return { kind: 'Document', html: '<p></p>' };
  const id = reference.slice(reference.indexOf(':') + 1);
  if (reference.startsWith('NOTE:')) return { kind: 'Document', html: fromMarkdown(notes.get(id).body) };
  if (reference.startsWith('DOC:')) {
    const { body, format } = notes.text(id);
    return { kind: 'Document', html: format === 'md' ? fromMarkdown(body) : literalDocument(body) };
  }
  const item = requireLibraryItem(id);
  return { kind: 'Document', html: await documentFileHtml(files, item) };
}

// Library labels are persisted as HTML, including the original apostrophe bytes.
const escapeHtml = (text: string) => text.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;');

async function documentFileHtml(files: DocumentFiles, item: LibraryItem) {
  const name = escapeHtml(item.name);
  if (item.kind === 'image') return `<p><span data-library-image="library-image:${item.id}" aria-label="${name}"></span></p>`;
  if (item.mime === 'application/pdf') return `<p><a href="${libraryFileHref(item.id)}">${name}</a></p>`;
  if (!/\.(docx|md|markdown|txt)$/iu.test(item.name) || item.size > 5 * 1024 * 1024) {
    throw new Error('Choose DOCX, Markdown, text, PDF or image files. Text documents can be up to 5 MB.');
  }
  const bytes = await files.read({ ...item, limit: item.size });
  if (/\.docx$/iu.test(item.name)) return importDocx(Buffer.from(bytes), files.validateDocx);
  const body = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  return /\.txt$/iu.test(item.name) ? literalDocument(body) : fromMarkdown(body);
}

function literalDocument(text: string) {
  const safe = escapeHtml(text);
  return cleanDocument(`<p>${safe.replaceAll(/\r?\n/gu, '<br>')}</p>`);
}

function noteSource({ notes }: Sources, { reference }: Block) {
  if (reference?.startsWith('NOTE:')) return notes.get(reference.slice(5));
}

function boundBlock(store: Ports['store'], office: OfficeCatalog, address: EditorAddress) {
  if (!address.node) return office.block(address.id);
  const { view } = store.get(address);
  const node = view.spec.nodes.find(({ id }) => id === address.node);
  if (!node) throw new Error('This embedded component is no longer on the page.');
  const block = location(node, address);
  if (block.reference?.startsWith('OFFICE:')) {
    const resource = office.block(block.reference.slice(7));
    if (resource.component !== block.component) throw new Error('Choose an Office source of the same type.');
    return { ...resource, title: node.props['title'] ? block.title : resource.title };
  }
  const resource = office.block(office.ensure(block).id);
  return { ...resource, title: node.props['title'] || node.label ? block.title : resource.title };
}

// An imported file keeps its file name as its title. Other dots, as in "v1.2 plan", belong to the name.
const importedExtensions = /(?<=.)(?:\.(?:docx?|xlsx?|pdf|csv|md|markdown|html?|txt|rtf|odt|ods))+$/iu;

function downloads(ports: Sources) {
  return async (block: Block, content: EmbeddedContent, format: 'csv' | 'xlsx' | 'docx' | 'pdf' | 'md' | 'html', sheet?: string): Promise<EditorDownload> => {
    const name = `${block.title.replace(importedExtensions, '').replaceAll(/[\\/:*?"<>|]/gu, '-')}.${format}`;
    if (content.kind === 'Document' && (format === 'docx' || format === 'pdf' || format === 'md' || format === 'html')) {
      return { name, ...await exportDocument(content.html, block.title, format, (id) => readExportImage(ports, id)) };
    }
    if (content.kind !== 'Spreadsheet' || (format !== 'csv' && format !== 'xlsx')) throw new Error('Choose an export format for this editor.');
    const original = format === 'xlsx' ? await originalWorkbook(ports, block.reference) : undefined;
    return { name, ...await exportWorkbook(content, format, sheet, original) };
  };
}

async function originalWorkbook(ports: Sources, reference?: string) {
  if (!reference?.startsWith('LIB:')) return;
  const item = ports.findLibraryItem(reference.slice(4));
  if (!item) return;
  return ports.officeDocuments.originalWorkbook(item);
}

type Write = { address: EditorAddress; revision: number; patch: EmbeddedPatch; ai?: boolean; validate?: () => void; undoRevision?: number; undoResource?: string };

async function readExportImage({ notes, findLibraryItem, files }: Sources, id: string) {
  const item = findLibraryItem(id);
  if (item?.kind === 'image' && item.size <= 2 * 1024 * 1024) {
    return `data:${item.mime};base64,${Buffer.from(await files.read({ ...item, limit: item.size })).toString('base64')}`;
  }
  return notes.image(id);
}

export function bindEmbeddedEditors(ports: Ports & { report?: ViewFailure }) {
  const engine = bindEditorStore(ports.db, ports.changed, ports.report);
  const select = new Map<string, { revision: number; selection: EditorSelection }>();
  const reveals: WorkbookReveals = new Map();
  const office = ports.bindOfficeCatalog({ engine, toMarkdown, fromMarkdown, emptySpreadsheet: () => blankWorkbook(ports.officeDocuments) });
  const open = openEditor(ports, engine, office, reveals);
  const execute = executeEdit(ports, engine, open, { select, reveals }, office);
  const download = downloads(ports);
  const exportSource = async (address: EditorAddress) => {
    const { block, state } = await open(address);
    const validateRevision = () => {
      assertTarget(ports, office, address, block);
      if (engine.get(block.key)?.revision !== state.revision) throw staleEditor();
    };
    // Only accepted text is written: suggestions waiting for review never leave the editor.
    const write = async (format: EditorExport['format'], sheet?: string) => {
      const file = await download(block, engine.acceptedContent(block.key, state), format, sheet);
      validateRevision();
      return file;
    };
    return { kind: block.component, revision: state.revision, pendingSuggestions: state.pending, write, validateRevision };
  };
  const exportFile = async (input: Omit<EditorExport, 'type'>) => {
    const source = await exportSource(input);
    if (source.revision !== input.revision) throw staleEditor();
    if (source.pendingSuggestions) throw new ToolInputError({ message: 'The owner must review pending suggestions before exporting.' });
    return { file: await source.write(input.format, input.sheet), validateRevision: source.validateRevision };
  };
  const request = async (input: Request) => {
    if (input.type === 'editorPatch') return requestPatch(execute, input);
    const { state, snapshot } = await open(input);
    if (input.type === 'editorOpen') return snapshot;
    if (state.revision !== input.revision) throw staleEditor();
    const key = selectionKey(input);
    if (input.selection && input.selection.from < input.selection.to) select.set(key, { revision: input.revision, selection: input.selection });
    else select.delete(key);
    return { complete: true } as const;
  };
  const officeRequest = (command: OfficeCommand) => {
    if (command.type === 'list') indexPageBlocks(ports.store, office);
    return office.request(command, async (id) => (await open({ id })).state);
  };
  const importDocuments = bindDocumentImports({ files: ports.files, changed: ports.changed, open, execute, office });
  return { open, execute, request, exportFile, exportSource, officeRequest, createDocument: office.createDocument, importDocuments, officeItem: office.get, findOfficeItem: office.find,
    pendingEdits: engine.pendingEdits, selection: (address: EditorAddress, revision: number) => selected(select, address, revision),
  };
}

async function requestPatch(execute: ReturnType<typeof executeEdit>, input: Extract<Request, { type: 'editorPatch' }>) {
  if (input.patch.op === 'sheet.manage_sheet' && input.patch.action === 'delete') {
    throw new ToolInputError({ message: 'Use the approved worksheet deletion command.' });
  }
  return execute({ address: input, revision: input.revision, patch: input.patch });
}

function bindDocumentImports({ files, changed, open, execute, office }: Pick<Ports, 'files' | 'changed'> & {
  open: ReturnType<typeof openEditor>; execute: ReturnType<typeof executeEdit>; office: OfficeCatalog;
}) {
  return async (items: LibraryItem[], target?: { address: EditorAddress; revision: number }) => {
    const fragments = await Promise.all(items.map((item) => documentFileHtml(files, item)));
    if (target) {
      const { snapshot } = await open(target.address);
      if (snapshot.kind !== 'Document' || snapshot.pending) throw new Error('Accept or undo the suggestions before importing.');
      return execute({ ...target, patch: { op: 'doc.edit', html: snapshot.html + fragments.join('') } });
    }
    const imported = items.map(({ id, name }) => {
      const reference = 'LIB:' + id;
      return office.ensure({ component: 'Document', key: `Document:${reference}`, title: name.slice(0, 120), reference });
    });
    changed();
    return imported;
  };
}

const selectionKey = ({ id, node }: EditorAddress) => `${id}/${node}`;
type Selections = Map<string, { revision: number; selection: EditorSelection }>;
type WorkbookReveals = Map<string, { key: string; revision: number; reveal: WorkbookReveal }>;
const selected = (map: Selections, address: EditorAddress, revision: number) => {
  const entry = map.get(selectionKey(address));
  return entry?.revision === revision ? entry.selection : undefined;
};
const staleEditor = () => new StaleInverseError('The editor changed. Open the current revision and retry.');

function openEditor(ports: Ports, engine: ReturnType<typeof bindEditorStore>, office: OfficeCatalog, reveals: WorkbookReveals) {
  return async (address: EditorAddress) => {
    const block = boundBlock(ports.store, office, address);
    const note = noteSource(ports, block);
    let state = engine.get(block.key);
    if (!state) {
      const content = await loadBlock(ports, block);
      assertTarget(ports, office, address, block);
      state = engine.open(block.key, content, note?.revision ?? null);
    }
    if (note && state.sourceRevision !== note.revision) {
      state = syncSourceRevision(engine, block, state, note);
    }
    const snapshot = engine.snapshot(block.key, block.title, state);
    const hint = reveals.get(selectionKey(address));
    if (snapshot.kind === 'Spreadsheet' && hint?.key === block.key && hint.revision === state.revision) snapshot.reveal = hint.reveal;
    return { block, state, snapshot };
  };
}

function syncSourceRevision(engine: ReturnType<typeof bindEditorStore>, block: Block, state: State, note: NonNullable<ReturnType<typeof noteSource>>) {
  const unchanged = state.content.kind === 'Document' && (state.content.html === fromMarkdown(note.body) || (!state.pending && toMarkdown(state.content.html) === note.body));
  const next = unchanged ? state.content : { kind: 'Document' as const, html: fromMarkdown(note.body) };
  return engine.commit({ key: block.key, state, next, pending: unchanged ? state.pending : 0,
    label: 'Note changed', sync: () => note.revision, reset: !unchanged, log: false });
}

function indexPageBlocks(store: Ports['store'], office: OfficeCatalog) {
  for (const { id } of store.list()) {
    const { view } = store.get({ id });
    for (const node of view.spec.nodes) {
      if (node.component !== 'Spreadsheet' && node.component !== 'Document') continue;
      const block = location(node, { id, node: node.id });
      if (!block.reference?.startsWith('OFFICE:')) office.ensure(block);
    }
  }
}

function assertTarget(ports: Ports, office: OfficeCatalog, address: EditorAddress, block: Block) {
  if (boundBlock(ports.store, office, address).key !== block.key) throw staleEditor();
}

function syncNote(ports: Ports, block: Block, state: { sourceRevision: number | null }, content: EmbeddedContent) {
  if (content.kind !== 'Document' || !block.reference?.startsWith('NOTE:')) return undefined;
  return () => {
    const note = noteSource(ports, block)!;
    if (note.revision !== state.sourceRevision) throw staleEditor();
    const body = toMarkdown(content.html);
    if (note.body === body) return note.revision;
    const { updatedAt: _updatedAt, ...draft } = note;
    return ports.notes.update({ ...draft, body }).revision;
  };
}

function recordWorkbookReveal(reveals: WorkbookReveals, { key, block, patch, ai, next }: {
  key: string; block: Block; patch: EmbeddedPatch; ai: boolean; next: EmbeddedContent;
}) {
  return ({ revision }: State) => {
    if (ai && patch.op === 'sheet.set_range' && next.kind === 'Spreadsheet') {
      const sheet = patch.sheet ?? next.workbook.worksheets[0]?.name;
      if (sheet) {
        reveals.set(key, { key: block.key, revision, reveal: { sheet, range: patch.range } });
        return;
      }
    }
    reveals.delete(key);
  };
}

function executeEdit(ports: Ports, engine: ReturnType<typeof bindEditorStore>, open: ReturnType<typeof openEditor>, { select, reveals }: { select: Selections; reveals: WorkbookReveals }, office: OfficeCatalog) {
  return async ({ address, revision, patch, ai = false, validate, undoRevision, undoResource }: Write) => {
    const { block, state, snapshot } = await open(address);
    requireEditTarget(state.revision, revision, block.key, undoResource);
    const edit = await nextEdit(ports, engine, block, state, patch, ai, selected(select, address, revision), undoRevision);
    assertTarget(ports, office, address, block);
    validate?.();
    if (!edit) return snapshot;
    const { next, pending } = edit;
    const sync = pending === 0 && !(state.pending && patch.op === 'undo') ? syncNote(ports, block, state, next) : undefined;
    const key = selectionKey(address);
    const saved = engine.commit({ ...edit, key: block.key, state, label: ai ? `AI · ${patch.op}` : patch.op, sync },
      recordWorkbookReveal(reveals, { key, block, patch, ai, next }));
    office.touch(block.key);
    select.delete(key);
    if (sync) ports.notes.changed();
    return engine.snapshot(block.key, block.title, saved);
  };
}

function requireEditTarget(actual: number, expected: number, key: string, undoResource?: string) {
  if (actual !== expected || (undoResource !== undefined && key !== undoResource)) throw staleEditor();
}

type State = NonNullable<ReturnType<ReturnType<typeof bindEditorStore>['get']>>;
async function nextEdit(ports: Sources, engine: ReturnType<typeof bindEditorStore>, block: Block, state: State, patch: EmbeddedPatch, ai: boolean, selection?: EditorSelection, undoRevision?: number) {
  if (patch.op === 'undo') return undoEdit(engine, block, state, undoRevision);
  if (patch.op === 'accept') {
    if (!state.pending) throw new ToolInputError({ message: 'There are no suggestions to accept.' });
    return { next: state.content, pending: 0, log: false };
  }
  return applyContentEdit(ports, block, state, patch, ai, selection);
}

function undoEdit(engine: EditorStore, block: Block, state: State, revision?: number) {
  const undo = engine.latest(block.key);
  if (!undo) throw new ToolInputError({ message: 'There are no edits to undo.' });
  if (revision !== undefined && undo.revision !== revision) throw staleEditor();
  return { next: JSON.parse(undo.before) as EmbeddedContent, pending: state.pending ? undo.before_pending : 0, undo };
}

async function applyContentEdit(ports: Sources, block: Block, state: State, patch: Exclude<EmbeddedPatch, { op: 'accept' | 'undo' }>, ai: boolean, selection?: EditorSelection) {
  if (!ai && state.pending) throw new ToolInputError({ message: 'Accept or undo the suggestions before editing.' });
  const next = await patchContent(ports, block, state.content, patch, selection);
  const nextText = JSON.stringify(next);
  if (state.text === nextText && patch.op !== 'sheet.recalc') return;
  const review = patch.op === 'doc.edit' && patch.review;
  const pending = (ai || review) && state.content.kind === 'Document' ? state.pending + 1 : 0;
  return { next, nextText, pending };
}

type ContentPatch = Exclude<EmbeddedPatch, { op: 'accept' | 'undo' }>;
type SpreadsheetPatch = Extract<ContentPatch, { op: `sheet.${string}` }>;

function isSheetPatch(patch: ContentPatch): patch is SpreadsheetPatch { return patch.op.startsWith('sheet.'); }

async function patchSpreadsheet(ports: Sources, block: Block, content: WorkbookContent, patch: SpreadsheetPatch) {
  if (patch.op === 'sheet.recalc') return recalculateInWorker(content);
  const bytes = needsOriginalLayout(patch) ? await originalWorkbook(ports, block.reference) : undefined;
  const imported = bytes ? await createNodeSheetCodec({}).open({ format: 'xlsx', bytes }) : [];
  // The store parses a private copy for this edit and retains the old JSON for undo.
  return patchWorkbook(content, patch, undefined, imported.map(({ name }) => name), true);
}

function patchContent(ports: Sources, block: Block, content: EmbeddedContent, patch: ContentPatch, selection?: EditorSelection) {
  if (isSheetPatch(patch)) {
    if (content.kind === 'Spreadsheet') return patchSpreadsheet(ports, block, content, patch);
  } else if (content.kind === 'Document') return patchDocument(content, patch, ports.files.validateDocx, selection);
  throw new Error('This command is for a different editor.');
}

export type EmbeddedEditors = ReturnType<typeof bindEmbeddedEditors>;
