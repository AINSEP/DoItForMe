import type { PdfApi } from '@jini-ai/office/pdf';
import type { ChatFailureReporter, ChatScopeReader, OfficeNotesReader, SourceRef } from '@difm/contracts';
import { linkedToChat, visibleItem } from '@difm/library-media/tools';
import { maxDocumentText, type Documents } from '@difm/notes-office';
import { bindActionSources, mayReadActionSource } from '@difm/tasks/adapters';
import type { DesktopRunScope } from '../../desktop-agent-turn-policy.ts';
import type { PdfLibrary } from '@jini-ai/office/pdf/signing';
import { workspaceFileGrants } from '../../workspace-files.ts';
import { readLibraryText } from './library-io.ts';
import type { DesktopLibrary } from './library-resources.ts';

export type ScopeLookup = ChatScopeReader<DesktopRunScope>;

export function bindActionSourceHost({ notes, pdfs, documents, api, library, report }: {
  notes: Pick<OfficeNotesReader, 'get'>; pdfs: PdfLibrary; documents: Documents; api: PdfApi;
  library?: Pick<DesktopLibrary, 'library' | 'files' | 'readWord' | 'readExcerpt'>; report?: ChatFailureReporter;
}) {
  const libraryAccess = library && {
    visible: ({ chatId, reference }: { chatId: string; reference: string }) => visibleItem({ library: library.library, chatId, reference }),
    linked: ({ id, chatId }: { id: string; chatId: string }) => linkedToChat({ library: library.library, id, chatId }),
  };
  const read = bindActionSources({
    notes, pdfs, documents, api,
    library: library && {
      get: library.library.get, maxChars: maxDocumentText,
      readText: (input) => readLibraryText({ ...library, ...input }),
    },
  });
  const allowed = ({ source, runId, scopeOf }: { source: SourceRef; runId: string; scopeOf: ScopeLookup }) =>
    mayReadActionSource({
      source, runId, pdfs, library: libraryAccess, report,
      scopeOf: (input) => {
        const scope = scopeOf(input);
        if (!scope) return null;
        const { libraryChatId, documentRefs, pdfFileIds, attachedFileIds } = scope;
        return { libraryChatId, documentRefs, pdfFileIds, attachedFileIds, fileGrants: workspaceFileGrants(scope) };
      },
    });
  return { read, allowed };
}
