import { allowChatPdf } from '../../pdf/access.ts';
export { mountDocumentSurfaces } from '../bridges/library-documents.ts';
export { registerSheetsIpc as mountSheets } from '../../sheets/ipc.ts';
import { bindPdfDialogs, readPickedPdf } from '../../pdf/dialogs.ts';
import { registerPdfAgentCommands, registerPdfCommands, type PdfCommandPorts } from '../../pdf/tools.ts';
import { createCheckedIpc, type AssertSender } from '../transport/handle-ipc.ts';
import { mountPdfCommands } from '../transport/pdf.ts';
import type { DatabaseSync } from 'node:sqlite';
import { createNodePdf, readPdfViewerAsset } from '@difm/pdf/node';
import { PDF_CHANNELS } from '../../../contracts/pdf.ts';
import { type DesktopLibrary } from '../bridges/library-resources.ts';
import { createPdfSigning } from '../../pdf/signing.ts';
import type { ServicePorts } from '../ports.ts';

export function wirePdf({ db, library, publishChange }: { db: DatabaseSync; library: DesktopLibrary['pdf']; publishChange: ServicePorts['publishChange'] }) {
  const api = createNodePdf();
  return { api, library, signing: createPdfSigning({ db, library, api, changed: () => publishChange({ channel: PDF_CHANNELS.changed }) }) };
}

export function mountPdf({ ipcMain, assertSender, dialog, window, ...ports }: Omit<PdfCommandPorts, 'importPdfs' | 'exportPdf' | 'loadAsset' | 'readPdf'> &
  Pick<ServicePorts, 'ipcMain' | 'dialog' | 'window'> & { assertSender: AssertSender }) {
  registerPdfCommands({ ...ports, loadAsset: readPdfViewerAsset, ...bindPdfDialogs({ dialog, window }), readPdf: readPickedPdf });
  registerPdfAgentCommands({ ...ports, allowed: (id, caller) =>
    allowChatPdf({ id, scope: caller.chatScope, isShared: ports.library.isShared, library: ports.items }) });
  mountPdfCommands(createCheckedIpc({ ipcMain, assertSender }), ports.registry, ports.signing);
}

export { buildSheetTools as sheetCommands } from '../../sheets/tools.ts';
