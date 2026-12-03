import type { HumanStep } from '@difm/commands';
import { registerAction, registerNativeAction } from '../commands/actions.ts';
import { userCall, type CommandCaller, type DesktopRegistry } from '../commands/service.ts';
import type { PdfApi, PdfSigningSuggestion } from '@difm/pdf';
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
import { allowChatPdf } from './access.ts';
import { registerSigningCommands } from './signing-commands.ts';
import { registerPdfViewCommands } from './view-commands.ts';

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
  changed: () => void;
}

function bindPdfIpc({ ipcMain, assertSender, registry }: PdfIpcPorts) {
  return <S extends z.ZodType>({ channel, id, description, schema, risk, run, humanStep }: {
    channel: string; id: string; description: string; schema: S; risk: 'read' | 'bulk' | 'external';
    run: (input: z.output<S>) => unknown;
    humanStep?: HumanStep;
  }) => {
    registerNativeAction(registry, { id: 'pdf.' + id, description, input: schema, risk, humanStep, apply: run });
    ipcMain.handle(channel, (event, raw: unknown) => {
      assertSender({ event });
      return registry.invoke('pdf.' + id, raw, userCall());
    });
  };
}

function pdfMethods({ library, api, importPdfs, exportPdf, loadAsset }: PdfIpcPorts): Pick<PdfBridge, 'import' | 'read' | 'share' | 'preview' | 'save' | 'loadAsset'> {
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

  const empty = z.strictObject({});
  const { registry } = ports;
  const catalog = createPdfCatalog({ library: ports.library, api: ports.api, signing: ports.signing });
  const requireAccess = (id: string, caller: CommandCaller) => {
    if (!ports.library.entry({ id }) || (caller.actor !== 'user' && !allowChatPdf({
      scope: caller.chatScope, id, isShared: ports.library.isShared, library: ports.items,
    }))) throw new Error('Use a PDF the user shared with the assistant on the PDFs page or made available in this conversation.');
  };
  const show = (caller: CommandCaller, page: string) => {
    if (caller.chatScope?.openPage) caller.chatScope.openPage(page);
    else ports.navigate?.(page);
  };
  const commandPorts = { ...ports, requireAccess, show };
  registerPdfPageCommands({ ...commandPorts, catalog });
  registerSigningCommands(commandPorts);
  registerPdfViewCommands(commandPorts);
  bindSigningIpc(bind, ports);
  for (const [channel, command] of [
    [PDF_CHANNELS.open, 'pdf.open'], [PDF_CHANNELS.find, 'pdf.find_text'],
    [PDF_CHANNELS.view, 'pdf.set_view'], [PDF_CHANNELS.viewState, 'pdf.view_state'],
    [PDF_CHANNELS.startSigning, 'pdf.start_signing'],
  ]) {
    ports.ipcMain.handle(channel!, (event, input: unknown) => {
      ports.assertSender({ event });
      return registry.invoke(command!, input, userCall());
    });
  }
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
    schema: pdfEdits, risk: 'external', humanStep: { reason: 'human-decision', hint: 'Use Download in the PDF viewer to choose where to save the PDF.', assistedBy: 'pdf.open' }, run: methods.save });
  bind({ channel: PDF_CHANNELS.loadAsset, id: 'viewerAsset', description: 'Load a PDF viewer asset.',
    schema: z.strictObject({ kind: z.enum(['cMapUrl', 'standardFontDataUrl', 'wasmUrl']), filename: z.string().max(100) }),
    risk: 'read', run: methods.loadAsset });
}

function bindSigningIpc(bind: ReturnType<typeof bindPdfIpc>, { signing, ipcMain, assertSender, registry }: PdfIpcPorts) {
  bind({ channel: PDF_SIGNING_CHANNELS.state, id: 'signingState', description: 'Read the local signing draft and saved appearance.',
    schema: pdfFileInput, risk: 'read', run: signing.state });
  ipcMain.handle(PDF_SIGNING_CHANNELS.detect, async (event, raw: unknown) => {
    assertSender({ event });
    const { suggestions } = await registry.invoke('pdf.detect_sign_fields', raw, userCall()) as { suggestions: PdfSigningSuggestion[] };
    return suggestions;
  });
  bind({ channel: PDF_SIGNING_CHANNELS.update, id: 'signingEdit', description: 'Edit the signing draft from the PDF viewer.',
    schema: updateSigning, risk: 'bulk', humanStep: { reason: 'human-signature', hint: 'Open the PDF signing workspace to apply or clear the signing mark.', assistedBy: 'pdf.start_signing' }, run: async ({ id, revision, change }) => {
      const target = { id, revision };
      const caller = userCall();
      switch (change.action) {
        case 'add':
          await registry.invoke('pdf.add_fields', { ...target, fields: change.fields }, caller);
          break;
        case 'edit':
          await registry.invoke('pdf.update_field', { ...target, fieldId: change.fieldId, changes: change.field }, caller);
          break;
        case 'remove':
          await registry.invoke('pdf.remove_field', { ...target, fieldId: change.fieldId }, caller);
          break;
        case 'signer':
          await registry.invoke('pdf.set_signer', { ...target, signer: change.signer }, caller);
          break;
        default:
          return signing.update({ ...target, change });
      }
      return signing.state({ id }).draft;
    } });
  bind({ channel: PDF_SIGNING_CHANNELS.adopt, id: 'signingAdopt', description: 'Save or remove the user’s reusable signing appearance.',
    schema: adoptSignature, risk: 'bulk', humanStep: { reason: 'human-signature', hint: 'Save or remove your reusable signature in the PDF signing workspace.', assistedBy: 'pdf.start_signing' }, run: signing.adopt });
  ipcMain.handle(PDF_SIGNING_CHANNELS.finish, async (event, raw: unknown) => {
    assertSender({ event });
    const input = finishSigning.parse(raw);
    await registry.invoke('pdf.finish_signing', input, userCall());
    return signing.state(input).draft;
  });
}
