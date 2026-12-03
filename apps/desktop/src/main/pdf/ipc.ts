import { registerAction, registerNativeAction } from '../commands/actions.ts';
import { userCall, type DesktopRegistry } from '../commands/service.ts';
import type { PdfApi } from '@difm/pdf';
import type { PdfAssetRequest } from '@difm/pdf/browser';
import type { IpcMain, IpcMainInvokeEvent } from 'electron';
import { z } from 'zod';
import { PDF_SIGNING_CHANNELS } from '../../contracts/pdf-signing.ts';
import { adoptSignature, finishSigning, updateSigning } from './signing-schemas.ts';
import type { PdfSigningService } from './signing.ts';
import { PDF_CHANNELS, type PdfBridge } from '../../contracts/pdf.ts';
import { pdfEdits, pdfFileInput } from './schemas.ts';
import type { PdfLibrary } from './library.ts';
import { createPdfCatalog } from './catalog.ts';
import { registerPdfPageCommands } from './page-commands.ts';
import type { Library } from '@difm/library';

interface PdfIpcPorts {
  registry: DesktopRegistry;
  ipcMain: Pick<IpcMain, 'handle'>;
  assertSender: (input: { event: IpcMainInvokeEvent }) => void;
  library: PdfLibrary;
  api: PdfApi;
  signing: PdfSigningService;
  importPdfs: () => Promise<{ name: string; bytes: Uint8Array }[]>;
  exportPdf: (input: { name: string; bytes: Uint8Array }) => Promise<boolean>;
  loadAsset: (input: PdfAssetRequest) => Promise<Uint8Array>;
  readPdf: (input: { filePath: string }) => Promise<{ name: string; bytes: Uint8Array }>;
  /** The whole Library, for chat-linked drafts and attachments. */
  items?: Library;
  navigate?: (page: string) => void;
}

function bindPdfIpc({ ipcMain, assertSender, registry }: PdfIpcPorts) {
  return <S extends z.ZodType>({ channel, id, description, schema, risk, run }: {
    channel: string; id: string; description: string; schema: S; risk: 'read' | 'bulk' | 'external';
    run: (input: z.output<S>) => unknown;
  }) => {
    registerNativeAction(registry, { id: 'pdf.' + id, description, input: schema, risk, apply: run });
    ipcMain.handle(channel, (event, raw: unknown) => {
      assertSender({ event });
      return registry.invoke('pdf.' + id, raw, userCall());
    });
  };
}

function pdfMethods({ library, api, importPdfs, exportPdf, loadAsset }: PdfIpcPorts): Omit<PdfBridge, 'onChanged' | 'signing' | 'list' | 'rename'> {
  const file = async ({ id }: { id: string }) => {
    const entry = await library.read({ id });
    if (!entry) throw new Error('PDF library item is unavailable.');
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

export function registerPdfIpc(ports: PdfIpcPorts) {
  const bind = bindPdfIpc(ports);
  const methods = pdfMethods(ports);
  bindSigningIpc(bind, ports.signing);
  const empty = z.strictObject({});
  const { registry } = ports;
  const catalog = createPdfCatalog({ library: ports.library, api: ports.api, signing: ports.signing });
  registerPdfPageCommands({ registry, library: ports.library, catalog, items: ports.items, navigate: ports.navigate, readPdf: ports.readPdf });
  registerAction(registry, { id: 'pdf.share', description: 'Change whether a local PDF is shared with chat.',
    input: pdfFileInput.extend({ shared: z.boolean() }), risk: 'local-reversible', uiOnly: true, apply: methods.share });
  ports.ipcMain.handle(PDF_CHANNELS.list, (event) => { ports.assertSender({ event }); return registry.invoke('pdf.list', {}, userCall()); });
  ports.ipcMain.handle(PDF_CHANNELS.rename, (event, input: unknown) => { ports.assertSender({ event }); return registry.invoke('pdf.rename', input, userCall()); });
  ports.ipcMain.handle(PDF_CHANNELS.share, async (event, input: unknown) => {
    ports.assertSender({ event });
    await registry.invoke('pdf.share', input, userCall());
  });
  bind({ channel: PDF_CHANNELS.import, id: 'pick', description: 'Import PDFs picked by the user.', schema: empty, risk: 'bulk', run: methods.import });
  bind({ channel: PDF_CHANNELS.read, id: 'readLocal', description: 'Open a PDF in the user’s PDF viewer.', schema: pdfFileInput, risk: 'read', run: methods.read });
  bind({ channel: PDF_CHANNELS.preview, id: 'preview', description: 'Preview PDF edits in the user’s viewer.', schema: pdfEdits, risk: 'read', run: methods.preview });
  bind({ channel: PDF_CHANNELS.save, id: 'export', description: 'Save a PDF copy to a location selected by the user.',
    schema: pdfEdits, risk: 'external', run: methods.save });
  bind({ channel: PDF_CHANNELS.loadAsset, id: 'viewerAsset', description: 'Load a PDF viewer asset.',
    schema: z.strictObject({ kind: z.enum(['cMapUrl', 'standardFontDataUrl', 'wasmUrl']), filename: z.string().max(100) }),
    risk: 'read', run: methods.loadAsset });
}

function bindSigningIpc(bind: ReturnType<typeof bindPdfIpc>, signing: PdfSigningService) {
  bind({ channel: PDF_SIGNING_CHANNELS.state, id: 'signingState', description: 'Read the local signing draft and saved appearance.',
    schema: pdfFileInput, risk: 'read', run: signing.state });
  bind({ channel: PDF_SIGNING_CHANNELS.detect, id: 'signingDetect', description: 'Detect possible PDF signature fields for review.',
    schema: pdfFileInput, risk: 'read', run: signing.detect });
  bind({ channel: PDF_SIGNING_CHANNELS.update, id: 'signingEdit', description: 'Edit the signing draft from the PDF viewer.',
    schema: updateSigning, risk: 'bulk', run: signing.update });
  bind({ channel: PDF_SIGNING_CHANNELS.adopt, id: 'signingAdopt', description: 'Save or remove the user’s reusable signing appearance.',
    schema: adoptSignature, risk: 'bulk', run: signing.adopt });
  bind({ channel: PDF_SIGNING_CHANNELS.finish, id: 'signingFinish', description: 'Save the signed PDF and its certificate to the Library.',
    schema: finishSigning, risk: 'bulk', run: (input) => signing.finish(input, 'user') });
}
