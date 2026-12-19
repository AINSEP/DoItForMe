import { revisionBinding, CommandRefusal } from '@difm/commands';
import { ToolInputError } from '@jini-ai/core';
import { jsonOutput, command, nativeOutput } from '../command.js';
import { type CommandCaller, type DesktopRegistry } from '../command.js';
import type { PdfApi } from '@difm/pdf';
import type { PdfAssetRequest } from '@difm/pdf/browser';
import { z } from 'zod';
import { adoptSignature, updateSigning } from './signing-schemas.js';
import type { PdfSigningService } from '../../core/pdf-signing-service.js';
import { type PdfBridge } from '@difm/contracts';
import { pdfEdits, pdfFileInput } from './schemas.js';
import type { PdfLibrary } from '../../core/pdf-library.js';
import { createPdfCatalog } from '../../core/pdf-catalog.js';
import { registerPdfPageCommands } from './page-commands.js';
import type { DocumentFailure, VisibleDocument } from '../../core/library-ports.js';
import { allowChatPdf } from './access.js';
import { registerSigningCommands } from './signing-commands.js';
import { registerPdfViewCommands } from './view-commands.js';
import { registerPdfArrangeCommands } from './arrange-commands.js';
import type { PdfPageReader } from '../../core/pdf-page-reader.js';

export interface PdfCommandPorts {
  /** Renders pages and reads scans with OCR; omit to leave out page images and OCR search. */
  pageReader?: PdfPageReader;
  registry: DesktopRegistry;
  library: PdfLibrary;
  api: PdfApi;
  signing: PdfSigningService;
  importPdfs: () => Promise<{ name: string; bytes: Uint8Array }[]>;
  exportPdf: (input: { name: string; bytes: Uint8Array }) => Promise<boolean>;
  loadAsset: (input: PdfAssetRequest) => Promise<Uint8Array>;
  readPdf: (input: { filePath: string }) => Promise<{ name: string; bytes: Uint8Array }>;
  /** The whole Library, for chat-linked drafts and attachments. */
  visible?: VisibleDocument;
  report?: DocumentFailure;
  invokeAsUser: (id: string, input: unknown) => Promise<unknown>;
  navigate?: (page: string) => void;
  changed: () => void;
  sheetHeight?: { read(): number | undefined; write(height: number): void };
}

function pdfMethods({ library, api, importPdfs, exportPdf, loadAsset }: PdfCommandPorts): Pick<PdfBridge, 'import' | 'read' | 'share' | 'preview' | 'save' | 'loadAsset'> {
  const file = async ({ id }: { id: string }) => {
    const entry = await library.read({ id });
    if (!entry) throw new CommandRefusal('INPUT', 'PDF library item is unavailable.');
    return entry;
  };
  const preview: PdfBridge['preview'] = async ({ id, values }) => {
    const { bytes } = await file({ id });
    return values && Object.keys(values).length ? api.fillForm({ bytes, values }) : { kind: 'ok', value: bytes };
  };
  return {
    import: async () => library.add({ files: await importPdfs(), status: 'local' }),
    read: async ({ id }) => {
      const { bytes, signed } = await file({ id });
      return { bytes, inspection: await api.inspect({ bytes }), electronicSigned: signed };
    },
    share: async (input) => library.share(input),
    preview,
    save: async (input) => {
      const { name, signed } = await file(input);
      const result = await preview(input);
      if (result.kind !== 'ok') return result;
      const saved = await exportPdf({ name: signed ? name : `${name.replace(/\.pdf$/iu, '')}-copy.pdf`, bytes: result.value });
      return { kind: 'ok', value: { saved } };
    },
    loadAsset,
  };
}

export function registerPdfCommands(ports: PdfCommandPorts) {
  const methods = pdfMethods(ports);

  const empty = z.strictObject({});
  const { registry } = ports;
  const catalog = createPdfCatalog({ library: ports.library, api: ports.api, signing: ports.signing, report: ports.report });
  const requireAccess = (id: string, caller: CommandCaller) => {
    if (!ports.library.entry({ id }) || (caller.actor !== 'user' && !allowChatPdf({
      scope: caller.chatScope, id, isShared: ports.library.isShared, visible: ports.visible,
    }))) throw new ToolInputError({ message: 'Use a PDF the user shared with the assistant on the PDFs page or made available in this conversation.' });
  };
  const show = (caller: CommandCaller, page: string) => {
    if (caller.chatScope?.openPage) caller.chatScope.openPage(page);
    else ports.navigate?.(page);
  };
  const commandPorts = { ...ports, requireAccess, show };
  registerPdfPageCommands({ ...commandPorts, catalog });
  registerSigningCommands(commandPorts);
  registerPdfViewCommands(commandPorts);
  registerPdfArrangeCommands(commandPorts);
  registry.register(command({ output: jsonOutput, id: 'pdf.share', description: 'Change whether a local PDF is shared with chat.',
    input: pdfFileInput.extend({ shared: z.boolean() }), risk: 'local-reversible', uiOnly: true, apply: methods.share }));
  bindSigningCommands(ports);
  registry.register(command({ ...nativeOutput, id: 'pdf.pick', description: 'Import PDFs picked by the user.', input: empty, risk: 'bulk', apply: methods.import }));
  registry.register(command({ ...nativeOutput, id: 'pdf.readLocal', description: 'Open a PDF in the user’s PDF viewer.', input: pdfFileInput, risk: 'read', apply: methods.read }));
  registry.register(command({ ...nativeOutput, id: 'pdf.preview', description: 'Preview PDF edits in the user’s viewer.', input: pdfEdits, risk: 'read', apply: methods.preview }));
  registry.register(command({ ...nativeOutput, id: 'pdf.export', description: 'Save a PDF copy to a location selected by the user.',
    approvalBinding: revisionBinding('1', 'pdf.export', pdfEdits, ({ id }) => JSON.stringify(ports.library.entry({ id }) ?? null)),
    input: pdfEdits, risk: 'external', humanStep: { reason: 'human-decision', hint: 'Use Download in the PDF viewer to choose where to save the PDF.', assistedBy: 'pdf.open' }, apply: methods.save }));
  registry.register(command({ ...nativeOutput, id: 'pdf.viewerAsset', description: 'Load a PDF viewer asset.',
    input: z.strictObject({ kind: z.enum(['cMapUrl', 'standardFontDataUrl', 'wasmUrl']), filename: z.string().max(100) }),
    risk: 'read', apply: methods.loadAsset }));
}

function bindSigningCommands({ signing, registry, invokeAsUser }: PdfCommandPorts) {
  registry.register(command({ ...nativeOutput, id: 'pdf.signingState', description: 'Read the local signing draft and saved appearance.',
    input: pdfFileInput, risk: 'read', apply: signing.state }));
  registry.register(command({ ...nativeOutput, id: 'pdf.signingEdit', description: 'Edit the signing draft from the PDF viewer.',
    input: updateSigning, risk: 'bulk', humanStep: { reason: 'human-signature', hint: 'Open the PDF signing workspace to apply or clear the signing mark.', assistedBy: 'pdf.start_signing' }, apply: async ({ id, revision, change }) => {
      const target = { id, revision };
      switch (change.action) {
        case 'add':
          await invokeAsUser('pdf.add_fields', { ...target, fields: change.fields });
          break;
        case 'edit':
          await invokeAsUser('pdf.update_field', { ...target, fieldId: change.fieldId, changes: { ...change.field, dateFormat: change.field.dateFormat ?? null } });
          break;
        case 'remove':
          await invokeAsUser('pdf.remove_field', { ...target, fieldId: change.fieldId });
          break;
        case 'signer':
          await invokeAsUser('pdf.set_signer', { ...target, signer: change.signer });
          break;
        default:
          return signing.update({ ...target, change });
      }
      return signing.state({ id }).draft;
    } }));
  registry.register(command({ ...nativeOutput, id: 'pdf.signingAdopt', description: 'Save or remove the user’s reusable signing appearance.',
    input: adoptSignature, risk: 'bulk', humanStep: { reason: 'human-signature', hint: 'Save or remove your reusable signature in the PDF signing workspace.', assistedBy: 'pdf.start_signing' }, apply: signing.adopt }));
}
