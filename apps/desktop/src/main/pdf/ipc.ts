import type { PdfApi } from '@difm/pdf';
import type { PdfAssetRequest } from '@difm/pdf/browser';
import type { IpcMain, IpcMainInvokeEvent } from 'electron';
import { z } from 'zod';
import { PDF_CHANNELS, type PdfBridge } from '../../contracts/pdf.ts';
import { pdfEdits, pdfFileInput } from './schemas.ts';
import type { PdfLibrary } from './library.ts';

interface PdfIpcPorts {
  ipcMain: Pick<IpcMain, 'handle'>;
  assertSender: (input: { event: IpcMainInvokeEvent }) => void;
  library: PdfLibrary;
  api: PdfApi;
  importPdfs: () => Promise<{ name: string; bytes: Uint8Array }[]>;
  exportPdf: (input: { name: string; bytes: Uint8Array }) => Promise<boolean>;
  loadAsset: (input: PdfAssetRequest) => Promise<Uint8Array>;
}

function bindPdfIpc({ ipcMain, assertSender }: Pick<PdfIpcPorts, 'ipcMain' | 'assertSender'>) {
  return <S extends z.ZodType>({ channel, schema, run }: { channel: string; schema: S; run: (input: z.output<S>) => unknown }) => {
    ipcMain.handle(channel, (event, raw: unknown) => {
      assertSender({ event });
      const input = schema.safeParse(raw);
      if (!input.success) throw new Error('Invalid PDF request.');
      return run(input.data);
    });
  };
}

function pdfMethods({ library, api, importPdfs, exportPdf, loadAsset }: PdfIpcPorts): Omit<PdfBridge, 'onChanged'> {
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
    list: async () => library.list(),
    import: async () => library.add({ files: await importPdfs(), status: 'local' }),
    read: async ({ id }) => {
      const { bytes } = await file({ id });
      return { bytes, inspection: await api.inspect({ bytes }) };
    },
    share: async (input) => library.share(input),
    preview,
    save: async (input) => {
      const { name } = await file(input);
      const result = await preview(input);
      if (result.kind !== 'ok') return result;
      const saved = await exportPdf({ name: `${name.replace(/\.pdf$/iu, '')}-copy.pdf`, bytes: result.value });
      return { kind: 'ok', value: { saved } };
    },
    loadAsset,
  };
}

export function registerPdfIpc(ports: PdfIpcPorts) {
  const bind = bindPdfIpc(ports);
  const methods = pdfMethods(ports);
  const empty = z.strictObject({});
  bind({ channel: PDF_CHANNELS.list, schema: empty, run: methods.list });
  bind({ channel: PDF_CHANNELS.import, schema: empty, run: methods.import });
  bind({ channel: PDF_CHANNELS.read, schema: pdfFileInput, run: methods.read });
  bind({ channel: PDF_CHANNELS.share, schema: pdfFileInput.extend({ shared: z.boolean() }), run: methods.share });
  bind({ channel: PDF_CHANNELS.preview, schema: pdfEdits, run: methods.preview });
  bind({ channel: PDF_CHANNELS.save, schema: pdfEdits, run: methods.save });
  bind({ channel: PDF_CHANNELS.loadAsset, schema: z.strictObject({
    kind: z.enum(['cMapUrl', 'standardFontDataUrl', 'wasmUrl']), filename: z.string().max(100),
  }), run: methods.loadAsset });
}
