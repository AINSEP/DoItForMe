import { revisionBinding, CommandRefusal } from '@difm/commands';
import { statSync } from 'node:fs';
import path from 'node:path';
import type { VisibleDocument } from '../../core/library-ports.js';
import { z } from 'zod';
import { jsonOutput, command } from '../command.js';
import type { CommandCaller, DesktopRegistry } from '../command.js';
import { pdfFileIdPattern } from '@difm/contracts';
import { allowChatPdf } from './access.js';
import type { PdfCatalog } from '../../core/pdf-catalog.js';
import type { RequirePdf } from './command-ports.js';
import type { PdfLibrary } from '../../core/pdf-library.js';
import { pdfFileInput } from './schemas.js';

class PdfImportIncomplete extends Error {}

type Ports = {
  registry: DesktopRegistry; library: PdfLibrary; catalog: PdfCatalog; visible?: VisibleDocument;
  requireAccess: RequirePdf; show: (caller: CommandCaller, page: string) => void;
  readPdf: (input: { filePath: string }) => Promise<{ name: string; bytes: Uint8Array }>;
};

const listInput = z.strictObject({ query: z.string().max(240).optional().describe('Only PDFs whose name contains this text.') });
const openInput = z.strictObject({
  id: z.string().regex(new RegExp(`^(?:PDF:|LIB:|library:)?${pdfFileIdPattern}$`, 'u'),
    'Use a PDF library UUID or a PDF:, LIB:, or library: reference.')
    .transform((id) => id.replace(/^(?:PDF:|LIB:|library:)/u, '')),
});
const renameInput = pdfFileInput.extend({ name: z.string().trim().min(1).max(240).describe('The new file name. .pdf is added when missing.') });
const importInput = z.strictObject({
  path: z.string().min(2).max(4096).optional().describe('Absolute path of a .pdf file on this computer. The user approves each path import.'),
  reference: z.string().regex(new RegExp(`^LIB:${pdfFileIdPattern}$`, 'u')).optional()
    .describe('A PDF attached to this chat, as its LIB:<uuid> reference.'),
}).refine(({ path: file, reference }) => Boolean(file) !== Boolean(reference), { message: 'Give either path or reference.' });

/** The PDFs page route. A record route opens the viewer with signing for that PDF. */
export const pdfPageRoute = (id?: string) => id ? `pdfs/${id}` : 'pdfs';

export function registerPdfPageCommands({ registry, library, catalog, visible, requireAccess, show, readPdf }: Ports) {
  const mayUse = (caller: CommandCaller, id: string) =>
    caller.actor === 'user' || allowChatPdf({ scope: caller.chatScope, id, isShared: library.isShared, visible });
  registry.register(command({ output: jsonOutput,
    id: 'pdf.list', input: listInput, risk: 'read',
    description: 'List PDFs on the Office › PDFs page with page counts, dates and signing progress (fields placed and still pending). ' +
      'The assistant sees the open PDF, shared PDFs and PDFs attached to or created in this chat.',
    apply: ({ query }, caller) => catalog.list({ query, include: ({ id }) => mayUse(caller, id) }),
  }));
  registry.register(command({ output: jsonOutput,
    id: 'pdf.open', input: openInput, risk: 'local-reversible',
    description: 'Open a shared or chat-approved PDF in the PDFs page viewer. Use the ID returned for the signed copy, an ID from pdf.list, or a PDF or Library reference. Read pdf.signing_state before modifying a signing draft.',
    apply: async ({ id }, caller) => {
      requireAccess(id, caller);
      show(caller, pdfPageRoute(id));
      return { opened: await catalog.describe(library.entry({ id })!) };
    },
  }));
  registry.register(command({ output: jsonOutput,
    id: 'pdf.rename', input: renameInput, risk: 'local-reversible',
    description: 'Rename a PDF in the Library.',
    apply: ({ id, name }, caller) => library.rename({ id, name, authorize: () => requireAccess(id, caller) }),
  }));
  registerPdfImport({ registry, library, catalog, readPdf, requireAccess });
}

function registerPdfImport({ registry, library, catalog, readPdf, requireAccess }: Pick<Ports, 'registry' | 'library' | 'catalog' | 'readPdf'> & {
  requireAccess: RequirePdf;
}) {
  registry.register(command({ output: jsonOutput,
    id: 'pdf.import', input: importInput, risk: 'local-reversible',
    approvalBinding: revisionBinding('1', 'pdf.import', importInput, ({ path }) => {
      const stat = path && statSync(path, { bigint: true, throwIfNoEntry: false });
      return JSON.stringify(stat ? [stat.dev, stat.ino, stat.size, stat.mtimeNs, stat.ctimeNs].map(String) : null);
    }),
    description: 'Add a PDF to the PDFs page from an absolute path on this computer or from a chat attachment. ' +
      'A path import asks the user first and shares the imported PDF with the assistant.',
    riskFor: ({ path: file }, caller) => file && caller.actor !== 'user' ? 'external' : 'local-reversible',
    approval: ({ path: file }) => ({ title: 'Import a PDF', confirmLabel: 'Import PDF',
      detail: `Import ${file ?? 'this PDF'} into Office › PDFs and share it with the assistant.` }),
    apply: async ({ path: file, reference }, caller) => {
      if (reference) {
        const id = reference.slice(4);
        requireAccess(id, caller);
        return { imported: await catalog.describe(library.entry({ id })!), note: 'This attachment is already listed on the PDFs page.' };
      }
      if (!file || !path.isAbsolute(file) || !/\.pdf$/iu.test(file)) throw new CommandRefusal('INPUT', 'Give an absolute path to a .pdf file.');
      const chatId = caller.chatScope?.libraryChatId;
      const [entry] = await library.add({ files: [await readPdf({ filePath: file })], status: 'local',
        link: chatId ? { kind: 'chat', targetId: chatId } : undefined });
      if (!entry) throw new PdfImportIncomplete('The PDF import did not create a Library item.');
      if (caller.actor !== 'user') await library.share({ id: entry.id, shared: true });
      return { imported: await catalog.describe(library.entry({ id: entry.id }) ?? entry) };
    },
  }));
}
