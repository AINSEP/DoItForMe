import { StaleInverseError } from '@difm/commands';
import { bindOfficeCatalog, type OfficeBlock } from '../composition/bridges/office-documents.ts';
import type { OfficeCommand, OfficeDocumentsPort } from '@difm/contracts';
import type { Worksheet } from '@difm/sheets';
import type { DatabaseSync } from 'node:sqlite';
import type { Library, LibraryItem } from '@difm/library-media';
import type { ViewStore } from './store.ts';
import type { DesktopNotes } from '@difm/notes-office';
import type { LibraryFileStore } from '../composition/bridges/library-files.ts';
import { libraryFileHref } from '../../features/files/contracts/index.ts';
import { libraryItem } from '../composition/bridges/library-files.ts';
import { viewCatalog } from '../../contracts/view-catalog.ts';
import type { EditorAddress, EditorDownload, EditorSelection, EmbeddedContent, WorkbookContent, EmbeddedPatch, embeddedCommand } from '../../contracts/embedded-editors.ts';
import type { ViewNode } from '../../contracts/views.ts';
import type { z } from 'zod';
import { bindEditorStore } from './embedded-store.ts';
import { exportWorkbook, patchWorkbook } from './embedded-sheets.ts';
import { cleanDocument, fromMarkdown, importDocx, patchDocument, toMarkdown } from './embedded-documents.ts';
import { exportDocument } from './embedded-exports.ts';
import type { ViewFailure } from '@difm/views-design';

export type EmbeddedSources = { library: Library; files: LibraryFileStore; officeDocuments: OfficeDocumentsPort<Worksheet, WorkbookContent['workbook']>; notes: DesktopNotes };
type Ports = EmbeddedSources & { db: DatabaseSync; store: ViewStore; changed: () => void };
type EditorExport = Extract<z.infer<typeof embeddedCommand>, { type: 'editorExport' }>;
type Request = Exclude<z.infer<typeof embeddedCommand>, EditorExport>;
type Block = OfficeBlock;
type OfficeCatalog = ReturnType<typeof bindOfficeCatalog<WorkbookContent>>;

function location(node: ViewNode, address: EditorAddress): Block {
  if (node.component !== 'Spreadsheet' && node.component !== 'Document') throw new Error('Choose a Spreadsheet or Document component.');
  const component = node.component;
  const props = viewCatalog[component].parse(node.props);
  const reference = props.reference;
  return { component, reference, title: props.title ?? node.label ?? component,
    key: reference ? `${component}:${reference}` : `${address.id}/${address.node}` };
}

function loadBlock(sources: EmbeddedSources, block: Block): Promise<EmbeddedContent> {
  return block.component === 'Spreadsheet'
    ? loadWorkbook(sources, block)
    : loadDocument(sources, block);
}

const blankWorkbook = (port: EmbeddedSources['officeDocuments']): WorkbookContent => ({
  kind: 'Spreadsheet', workbook: { format: 'xlsx', worksheets: [port.emptyWorksheet()] }, charts: [],
});

async function loadWorkbook({ officeDocuments }: EmbeddedSources, { reference }: Block): Promise<EmbeddedContent> {
  if (!reference) return blankWorkbook(officeDocuments);
  const workbook = await officeDocuments.openWorkbook({ id: reference.slice(4) });
  return { kind: 'Spreadsheet', workbook, charts: [] };
}

async function loadDocument({ notes, library, files }: EmbeddedSources, { reference }: Block): Promise<EmbeddedContent> {
  if (!reference) return { kind: 'Document', html: '<p></p>' };
  const id = reference.slice(reference.indexOf(':') + 1);
  if (reference.startsWith('NOTE:')) return { kind: 'Document', html: fromMarkdown(notes.notes.get({ id }).body) };
  if (reference.startsWith('DOC:')) {
    const { body, format } = notes.documents.text({ id });
    return { kind: 'Document', html: format === 'md' ? fromMarkdown(body) : literalDocument(body) };
  }
  const item = libraryItem({ library, id });
  return { kind: 'Document', html: await documentFileHtml(files, item) };
}

const escapeHtml = (text: string) => text.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;');

async function documentFileHtml(files: LibraryFileStore, item: LibraryItem) {
  const name = escapeHtml(item.name);
  if (item.kind === 'image') return `<p><span data-library-image="library-image:${item.id}" aria-label="${name}"></span></p>`;
  if (item.mime === 'application/pdf') return `<p><a href="${libraryFileHref(item.id)}">${name}</a></p>`;
  if (!/\.(docx|md|markdown|txt)$/iu.test(item.name) || item.size > 5 * 1024 * 1024) {
    throw new Error('Choose DOCX, Markdown, text, PDF or image files. Text documents can be up to 5 MB.');
  }
  const bytes = await files.read({ ...item, limit: item.size });
  if (/\.docx$/iu.test(item.name)) return importDocx(Buffer.from(bytes));
  const body = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  return /\.txt$/iu.test(item.name) ? literalDocument(body) : fromMarkdown(body);
}

function literalDocument(text: string) {
  const safe = escapeHtml(text);
  return cleanDocument(`<p>${safe.replaceAll(/\r?\n/gu, '<br>')}</p>`);
}

function noteSource({ notes }: EmbeddedSources, { reference }: Block) {
  if (reference?.startsWith('NOTE:')) return notes.notes.get({ id: reference.slice(5) });
}

function boundBlock(store: ViewStore, office: OfficeCatalog, address: EditorAddress) {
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

function downloads(ports: EmbeddedSources) {
  return async (block: Block, content: EmbeddedContent, format: 'csv' | 'xlsx' | 'docx' | 'pdf' | 'md' | 'html', sheet?: string): Promise<EditorDownload> => {
    const name = `${block.title.replaceAll(/[\\/:*?"<>|]/gu, '-')}.${format}`;
    if (content.kind === 'Document' && (format === 'docx' || format === 'pdf' || format === 'md' || format === 'html')) {
      return { name, ...await exportDocument(content.html, block.title, format, (id) => readExportImage(ports, id)) };
    }
    if (content.kind !== 'Spreadsheet' || (format !== 'csv' && format !== 'xlsx')) throw new Error('Choose an export format for this editor.');
    const original = format === 'xlsx' ? await originalWorkbook(ports, block.reference) : undefined;
    return { name, ...await exportWorkbook(content, format, sheet, original) };
  };
}

async function originalWorkbook(ports: EmbeddedSources, reference?: string) {
  if (!reference?.startsWith('LIB:')) return;
  const item = ports.library.get({ id: reference.slice(4) });
  if (!item) return;
  return ports.officeDocuments.originalWorkbook(item);
}

type Write = { address: EditorAddress; revision: number; patch: EmbeddedPatch; ai?: boolean; validate?: () => void; undoRevision?: number; undoResource?: string };

async function readExportImage({ notes, library, files }: EmbeddedSources, id: string) {
  const item = library.get({ id });
  if (item?.kind === 'image' && item.size <= 2 * 1024 * 1024) {
    return `data:${item.mime};base64,${Buffer.from(await files.read({ ...item, limit: item.size })).toString('base64')}`;
  }
  return notes.documents.get({ id })?.image ? notes.documents.image({ id }) : undefined;
}

export function bindEmbeddedEditors(ports: Ports & { report?: ViewFailure }) {
  const engine = bindEditorStore(ports.db, ports.changed, ports.report);
  const select = new Map<string, { revision: number; selection: EditorSelection }>();
  const office = bindOfficeCatalog<WorkbookContent>({ ...ports, engine, toMarkdown, fromMarkdown, emptySpreadsheet: () => blankWorkbook(ports.officeDocuments) });
  const open = openEditor(ports, engine, office);
  const execute = executeEdit(ports, engine, open, select, office);
  const download = downloads(ports);
  const exportFile = async (input: Omit<EditorExport, 'type'>, acceptedOnly = false) => {
    const { block, state } = await open(input);
    if (state.revision !== input.revision) throw staleEditor();
    if (state.pending && !acceptedOnly) throw new Error('Accept or undo the suggestions before exporting.');
    const content = engine.acceptedContent(block.key, state);
    const file = await download(block, content, input.format, input.sheet);
    const validateRevision = () => {
      assertTarget(ports, office, input, block);
      if (engine.get(block.key)?.revision !== state.revision) throw staleEditor();
    };
    validateRevision();
    return { file, pendingSuggestions: state.pending, validateRevision };
  };
  const request = async (input: Request) => {
    if (input.type === 'editorPatch') return execute({ address: input, revision: input.revision, patch: input.patch });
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
  return { open, execute, request, exportFile, officeRequest, createDocument: office.createDocument, importDocuments, officeItem: office.get, findOfficeItem: office.find,
    pendingEdits: engine.pendingEdits, selection: (address: EditorAddress, revision: number) => selected(select, address, revision),
  };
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
const selected = (map: Selections, address: EditorAddress, revision: number) => {
  const entry = map.get(selectionKey(address));
  return entry?.revision === revision ? entry.selection : undefined;
};
const staleEditor = () => new StaleInverseError('The editor changed. Open the current revision and retry.');

function openEditor(ports: Ports, engine: ReturnType<typeof bindEditorStore>, office: OfficeCatalog) {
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
    return { block, state, snapshot: engine.snapshot(block.key, block.title, state) };
  };
}

function syncSourceRevision(engine: ReturnType<typeof bindEditorStore>, block: Block, state: State, note: NonNullable<ReturnType<typeof noteSource>>) {
  const unchanged = state.content.kind === 'Document' && (state.content.html === fromMarkdown(note.body) || (!state.pending && toMarkdown(state.content.html) === note.body));
  const next = unchanged ? state.content : { kind: 'Document' as const, html: fromMarkdown(note.body) };
  return engine.commit({ key: block.key, state, next, pending: unchanged ? state.pending : 0,
    label: 'Note changed', sync: () => note.revision, reset: !unchanged, log: false });
}

function indexPageBlocks(store: ViewStore, office: OfficeCatalog) {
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
    return ports.notes.notes.update({ ...draft, body }).revision;
  };
}

function executeEdit(ports: Ports, engine: ReturnType<typeof bindEditorStore>, open: ReturnType<typeof openEditor>, select: Selections, office: OfficeCatalog) {
  return async ({ address, revision, patch, ai = false, validate, undoRevision, undoResource }: Write) => {
    const { block, state, snapshot } = await open(address);
    requireEditTarget(state.revision, revision, block.key, undoResource);
    const edit = await nextEdit(engine, block, state, patch, ai, selected(select, address, revision), undoRevision);
    assertTarget(ports, office, address, block);
    validate?.();
    if (!edit) return snapshot;
    const { next, pending } = edit;
    const sync = pending === 0 && !(state.pending && patch.op === 'undo') ? syncNote(ports, block, state, next) : undefined;
    const saved = engine.commit({ ...edit, key: block.key, state, label: ai ? `AI · ${patch.op}` : patch.op, sync });
    office.touch(block.key);
    select.delete(selectionKey(address));
    if (sync) ports.notes.changed();
    return engine.snapshot(block.key, block.title, saved);
  };
}

function requireEditTarget(actual: number, expected: number, key: string, undoResource?: string) {
  if (actual !== expected || (undoResource !== undefined && key !== undoResource)) throw staleEditor();
}

type State = NonNullable<ReturnType<ReturnType<typeof bindEditorStore>['get']>>;
async function nextEdit(engine: ReturnType<typeof bindEditorStore>, block: Block, state: State, patch: EmbeddedPatch, ai: boolean, selection?: EditorSelection, undoRevision?: number) {
  if (patch.op === 'undo') {
    const undo = engine.latest(block.key);
    if (!undo) throw new Error('There are no edits to undo.');
    if (undoRevision !== undefined && undo.revision !== undoRevision) throw staleEditor();
    return { next: JSON.parse(undo.before) as EmbeddedContent, pending: state.pending ? undo.before_pending : 0, undo };
  }
  if (patch.op === 'accept') {
    if (!state.pending) throw new Error('There are no suggestions to accept.');
    return { next: state.content, pending: 0, log: false };
  }
  return applyContentEdit(state, patch, ai, selection);
}

async function applyContentEdit(state: State, patch: Exclude<EmbeddedPatch, { op: 'accept' | 'undo' }>, ai: boolean, selection?: EditorSelection) {
  if (!ai && state.pending) throw new Error('Accept or undo the suggestions before editing.');
  const next = await patchContent(state.content, patch, selection);
  if (JSON.stringify(state.content) === JSON.stringify(next) && patch.op !== 'sheet.recalc') return;
  const review = patch.op === 'doc.edit' && patch.review;
  const pending = (ai || review) && state.content.kind === 'Document' ? state.pending + 1 : 0;
  return { next, pending };
}

type ContentPatch = Exclude<EmbeddedPatch, { op: 'accept' | 'undo' }>;
type SpreadsheetPatch = Extract<ContentPatch, { op: `sheet.${string}` }>;

function isSheetPatch(patch: ContentPatch): patch is SpreadsheetPatch { return patch.op.startsWith('sheet.'); }

function patchContent(content: EmbeddedContent, patch: ContentPatch, selection?: EditorSelection) {
  if (isSheetPatch(patch)) {
    if (content.kind === 'Spreadsheet') return patchWorkbook(content, patch);
  } else if (content.kind === 'Document') return patchDocument(content, patch, selection);
  throw new Error('This command is for a different editor.');
}

export type EmbeddedEditors = ReturnType<typeof bindEmbeddedEditors>;
