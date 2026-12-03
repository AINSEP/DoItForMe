import path from 'node:path';
import type { Library } from '@difm/library';
import { z } from 'zod';
import { registerAction } from '../commands/actions.ts';
import type { CommandCaller, DesktopRegistry } from '../commands/service.ts';
import { pdfFileIdPattern } from '../../contracts/pdf.ts';
import { allowChatPdf } from './access.ts';
import type { PdfCatalog } from './catalog.ts';
import type { PdfLibrary } from './library.ts';
import { pdfFileInput } from './schemas.ts';

type Ports = {
  registry: DesktopRegistry; library: PdfLibrary; catalog: PdfCatalog; items?: Library;
  navigate?: (page: string) => void;
  readPdf: (input: { filePath: string }) => Promise<{ name: string; bytes: Uint8Array }>;
};

const listInput = z.strictObject({ query: z.string().max(240).optional().describe('Only PDFs whose name contains this text.') });
const renameInput = pdfFileInput.extend({ name: z.string().trim().min(1).max(240).describe('The new file name. .pdf is added when missing.') });
const importInput = z.strictObject({
  path: z.string().min(2).max(4096).optional().describe('Absolute path of a .pdf file on this computer. The user approves each path import.'),
  reference: z.string().regex(new RegExp(`^LIB:${pdfFileIdPattern}$`, 'u')).optional()
    .describe('A PDF attached to this chat, as its LIB:<uuid> reference.'),
}).refine(({ path: file, reference }) => Boolean(file) !== Boolean(reference), { message: 'Give either path or reference.' });

/** The PDFs page route. A record route opens the viewer with signing for that PDF. */
export const pdfPageRoute = (id?: string) => id ? `pdfs/${id}` : 'pdfs';

export function registerPdfPageCommands({ registry, library, catalog, items, navigate, readPdf }: Ports) {
  const mayUse = (caller: CommandCaller, id: string) =>
    caller.actor === 'user' || allowChatPdf({ scope: caller.chatScope, id, isShared: library.isShared, library: items });
  const requireAccess = (caller: CommandCaller, id: string) => {
    if (!library.entry({ id }) || !mayUse(caller, id)) {
      throw new Error('This PDF is unavailable. Ask the user to share it with the assistant on the PDFs page.');
    }
  };
  /** An assistant turn opens the page in the window that asked; other callers use app-wide navigation. */
  const show = (caller: CommandCaller, page: string) => {
    if (caller.chatScope?.openPage) caller.chatScope.openPage(page);
    else navigate?.(page);
  };
  registerAction(registry, {
    id: 'pdf.list', input: listInput, risk: 'read',
    description: 'List PDFs on the Office › PDFs page with page counts, dates and signing progress (fields placed and still pending). ' +
      'The assistant sees PDFs the user shared with it, plus PDFs attached to or created in this chat.',
    apply: ({ query }, caller) => catalog.list({ query, include: ({ id }) => mayUse(caller, id) }),
  });
  registerAction(registry, {
    id: 'pdf.open', input: pdfFileInput, risk: 'local-reversible',
    description: 'Open a PDF in the PDFs page viewer, where the user can review, fill and sign it.',
    apply: async ({ id }, caller) => {
      requireAccess(caller, id);
      show(caller, pdfPageRoute(id));
      return { opened: await catalog.describe(library.entry({ id })!) };
    },
  });
  registerAction(registry, {
    id: 'pdf.rename', input: renameInput, risk: 'local-reversible',
    description: 'Rename a PDF in the Library.',
    apply: ({ id, name }, caller) => library.rename({ id, name, authorize: () => requireAccess(caller, id) }),
  });
  registerPdfImport({ registry, library, catalog, readPdf, requireAccess });
}

function registerPdfImport({ registry, library, catalog, readPdf, requireAccess }: Pick<Ports, 'registry' | 'library' | 'catalog' | 'readPdf'> & {
  requireAccess: (caller: CommandCaller, id: string) => void;
}) {
  registerAction(registry, {
    id: 'pdf.import', input: importInput, risk: 'local-reversible',
    description: 'Add a PDF to the PDFs page from an absolute path on this computer or from a chat attachment. ' +
      'A path import asks the user first and shares the imported PDF with the assistant.',
    riskFor: ({ path: file }, caller) => file && caller.actor !== 'user' ? 'external' : 'local-reversible',
    approval: ({ path: file }) => ({ title: 'Import a PDF', confirmLabel: 'Import PDF',
      detail: `Import ${file ?? 'this PDF'} into Office › PDFs and share it with the assistant.` }),
    apply: async ({ path: file, reference }, caller) => {
      if (reference) {
        const id = reference.slice(4);
        requireAccess(caller, id);
        return { imported: await catalog.describe(library.entry({ id })!), note: 'This attachment is already listed on the PDFs page.' };
      }
      if (!file || !path.isAbsolute(file) || !/\.pdf$/iu.test(file)) throw new Error('Give an absolute path to a .pdf file.');
      const chatId = caller.chatScope?.libraryChatId;
      const [entry] = await library.add({ files: [await readPdf({ filePath: file })], status: 'local',
        link: chatId ? { kind: 'chat', targetId: chatId } : undefined });
      if (!entry) throw new Error('The PDF could not be imported.');
      if (caller.actor !== 'user') await library.share({ id: entry.id, shared: true });
      return { imported: await catalog.describe(library.entry({ id: entry.id }) ?? entry) };
    },
  });
}
