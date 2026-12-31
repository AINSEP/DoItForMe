import { deckTrash } from '../bridges/deck-trash.ts';
import { moveToTrashReview } from '../../trash/ipc.ts';
import { type TrashService } from '../bridges/admin-storage.ts';
import { createNodePdf, openPdfRaster, readPdfViewerAsset } from '@jini-ai/office/pdf/pdfjs-node';
import { createPdfLibEdits } from '@jini-ai/office/pdf/pdf-lib';
import { readFile } from 'node:fs/promises';
import { CommandRefusal } from '@difm/commands';
import { startLocalOcr } from '@difm/library-media/adapters';
import { deckChannels, deckRequest, PDF_CHANNELS, SHEETS_CHANNEL } from '@difm/contracts';
import { type DesktopSheets, type DocumentFailure, type Presentations } from '@difm/documents';
import type { PdfSigningService } from '@jini-ai/office/pdf/signing';
import { createPdfPageReader, type PdfPageReader } from '@jini-ai/office/pdf/tools';
import { compileSlideCss, createPdfSigning, createSlideDocuments, createSlideRenderer, readPresentation, openSlideDecks, openSlideMarkups } from '@difm/documents/adapters';
import { allowChatPdf, buildSheetTools, registerDeckCommands, registerLocalSheetCommands, registerPdfAgentCommands,
  registerPdfCommands, registerSlideReview, sheetRequest, type PdfCommandPorts } from '@difm/documents/tools';
import type { DatabaseSync } from 'node:sqlite';
import { userCall, type DesktopRegistry, type DesktopCommands } from '../../commands/service.ts';
import { bindSlideAssets } from '../../slides/assets.ts';
import { openSlideCapture } from '../../slides/render.ts';
import { updateRunWorkspace } from '../../desktop-agent-turn-policy.ts';
import { bindPdfDialogs, readPickedPdf } from '../../pdf/dialogs.ts';
import type { DesktopLibrary } from '../bridges/library-resources.ts';
import { visibleDocument } from '../bridges/library-documents.ts';
import { saveOfficeExports } from '../bridges/library-io.ts';
import { libraryItem } from '../bridges/library-files.ts';
import { createCheckedIpc, type AssertSender } from '../transport/handle-ipc.ts';
import { mountPdfCommands } from '../transport/pdf.ts';
import type { ServicePorts } from '../ports.ts';

type IpcPorts = Pick<ServicePorts, 'ipcMain'> & { assertSender: AssertSender; registry: DesktopRegistry };
// Reading a document's structure draws no text, so it loads no font.
const noFont = async (): Promise<never> => { throw new Error('Counting PDF pages loads no font.'); };

type PdfServices = { api: PdfCommandPorts['api']; library: DesktopLibrary['pdf']; signing: PdfSigningService; pageReader: PdfPageReader; sheetHeight: PdfCommandPorts['sheetHeight'] };

export function wirePdf({ db, library, publishChange, systemLocale }: { db: DatabaseSync; library: DesktopLibrary['pdf'] } & Pick<ServicePorts, 'publishChange' | 'systemLocale'>): PdfServices {
  const api = { ...createNodePdf(), inspectStructure: createPdfLibEdits({ loadFont: noFont, loadSignatureFont: noFont }).inspectStructure };
  const key = 'pdfViewerSheetHeight';
  const read = db.prepare('SELECT value FROM app_settings WHERE key = ?');
  const write = db.prepare('INSERT INTO app_settings VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value');
  const sheetHeight = {
    read: () => { const row = read.get(key); return row && Number(row.value); },
    write: (height: number) => { write.run(key, String(height)); },
  };
  const pageReader = createPdfPageReader({ openRaster: openPdfRaster, startOcr: startLocalOcr, limits: { maxPages: 8 } });
  return { api, library, sheetHeight, pageReader, signing: createPdfSigning({ db, library, api, dateLocale: systemLocale, changed: () => publishChange({ channel: PDF_CHANNELS.changed }) }) };
}

export function mountPdf({ ipcMain, assertSender, dialog, window, downloads, items, registry, ...ports }: Omit<PdfCommandPorts, 'registry' | 'importPdfs' | 'exportPdf' | 'loadAsset' | 'readPdf' | 'invokeAsUser' | 'visible'> &
  IpcPorts & Pick<ServicePorts, 'dialog' | 'window' | 'downloads'> & { items: DesktopLibrary['library'] }) {
  const visible = visibleDocument(items);
  registerPdfCommands({ ...ports, visible, registry, loadAsset: readPdfViewerAsset, ...bindPdfDialogs({ dialog, window, downloads }), readPdf: readPickedPdf,
    invokeAsUser: (id, input) => registry.invoke(id, input, userCall()) });
  registerPdfAgentCommands({ ...ports, registry, allowed: (id, caller) =>
    allowChatPdf({ id, scope: caller.chatScope, isShared: ports.library.isShared, visible }) });
  mountPdfCommands(createCheckedIpc({ ipcMain, assertSender }), registry, ports.signing);
}

export function mountSheets({ ipcMain, assertSender, registry, sheets, library }: IpcPorts & {
  sheets: DesktopSheets; library: DesktopLibrary['library'];
}) {
  registerLocalSheetCommands({ registry, sheets, visible: visibleDocument(library) });
  const ipc = createCheckedIpc({ ipcMain, assertSender });
  ipc.handlePort(SHEETS_CHANNEL, sheetRequest, (data) => {
    if (data.type !== 'save') return registry.invoke(data.type === 'open' ? 'sheet.openLocal' : 'sheet.listLocal', data, userCall());
    return registry.invoke('sheet.setRange', { id: data.id, edits: data.edits }, userCall());
  });
}

function bindPresentationFiles({ library, files }: DesktopLibrary): Presentations['open'] {
  return async ({ reference, chatId, approved }) => {
    const item = chatId ? visibleDocument(library)({ reference, chatId, approved }) : libraryItem({ library, id: reference.slice(4) });
    if (!/\.(?:pptx|potx)$/iu.test(item.name)) throw new CommandRefusal('INPUT', 'Choose a PowerPoint (.pptx) file from the Library.');
    return { name: item.name, bytes: await readFile(files.blobPath(item)) };
  };
}

export function mountDocumentSurfaces({ db, trash, publishChange, ipcMain, assertSender, library, registry, commands, diagnostics }: IpcPorts &
  Pick<ServicePorts, 'publishChange' | 'diagnostics'> & { db: DatabaseSync; trash: TrashService; library: DesktopLibrary; commands: DesktopCommands }) {
  const report: DocumentFailure | undefined = diagnostics?.record;
  const changed = () => publishChange({ channel: deckChannels.changed });
  const store = openSlideDecks({ db, changed, trash: deckTrash(db, trash, changed) });
  const assets = bindSlideAssets(library);
  const documents = createSlideDocuments({ assets, compileCss: (sources, style) => compileSlideCss(sources, style, report) });
  const renderer = createSlideRenderer({ open: openSlideCapture, report });
  registerDeckCommands({ reviewTrash: moveToTrashReview, store, assets, documents, registry, renderer, report,
    presentations: { open: bindPresentationFiles(library), read: readPresentation,
      saveImages: async (images, options) => (await saveOfficeExports(library, images, options)).map(({ reference }) => reference) },
    navigate: (page) => { commands.navigate({ page }); },
    setWorkspace: (caller, context) => { if (caller.chatScope) updateRunWorkspace(caller.chatScope, context); },
    exportFile: async (file, options) => (await saveOfficeExports(library, [file], options))[0]!,
  });
  registerSlideReview({ store, documents, registry, renderer, markups: openSlideMarkups(db) });
  const ipc = createCheckedIpc({ ipcMain, assertSender });
  ipc.handlePort(deckChannels.request, deckRequest, ({ type, ...data }) =>
    registry.invoke(`deck.${type}`, data, userCall()));
}

type SheetCommandPorts = Omit<Parameters<typeof buildSheetTools>[0], 'visible'> & { library: DesktopLibrary['library'] };
export function sheetCommands({ library, ...ports }: SheetCommandPorts) {
  return buildSheetTools({ ...ports, visible: visibleDocument(library) });
}

export function bindDocuments(ports: Parameters<typeof mountDocumentSurfaces>[0] &
  Pick<ServicePorts, 'dialog' | 'window' | 'downloads'> & { pdf: PdfServices }) {
  const { library, registry, ipcMain, assertSender, pdf, commands, dialog, window, downloads, publishChange, diagnostics } = ports;
  mountDocumentSurfaces(ports);
  mountSheets({ registry, ipcMain, assertSender, sheets: library.sheets, library: library.library });
  mountPdf({ registry, ipcMain, assertSender, ...pdf, dialog, window, downloads, items: library.library, report: diagnostics?.record,
    changed: () => publishChange({ channel: PDF_CHANNELS.viewChanged }), navigate: (page) => { commands.navigate({ page }); } });
}

export { createPdfSigning, openSlideDecks };
