import { documentCatalog, documentReadCommands, officeCatalog } from '@difm/notes-office/tools';
import { workspaceFileGrants } from '../../workspace-files.ts';
import { visibleItem } from '@difm/library-media/tools';
import { libraryItem } from './library-files.ts';
import { chatRun, type OfficeSession } from '@difm/contracts';
import { scopedRecordCommand } from '../../commands/scoped.ts';
import { embeddedEdits, exportChatDocument, importOfficeFiles, readOfficeDocument, saveChatDocument, saveLocalDocument, sheetTools } from '@difm/views-design/tools';
import { updateRunWorkspace, type DesktopRunScope } from '../../desktop-agent-turn-policy.ts';
import { patchDocument, readDocument } from './views-editor-io.ts';
import { bounds, readRange } from './views-editor-io.ts';
import type { EmbeddedEditors, EmbeddedSources } from './views-editor-io.ts';
import type { ViewStore } from './views-storage.ts';
import type { CommandCaller, DesktopRegistry } from '../../commands/service.ts';
import { saveOfficeExports } from './library-io.ts';

type Ports = {
  openOffice: (route: string, runId: string) => void;
  editors: EmbeddedEditors; store: ViewStore; officeSession: OfficeSession<AbortSignal>;
  chatForRun: (id: string) => string | undefined;
  scopeForRun: (runId: string) => DesktopRunScope | undefined;
};

type DocumentPorts = { editors: EmbeddedEditors; store: ViewStore; officeSession: OfficeSession<AbortSignal> } & Pick<EmbeddedSources, 'library' | 'files'>;

function requireSource(ports: DocumentPorts, caller: CommandCaller, reference: string) {
  return caller.actor === 'user'
    ? libraryItem({ library: ports.library, id: reference.slice(4) })
    : visibleItem({ library: ports.library, reference, chatId: caller.scope, approved: workspaceFileGrants(caller.chatScope) });
}

export function registerDocumentCommands(registry: DesktopRegistry, ports: DocumentPorts) {
  const saveExports: Parameters<typeof exportChatDocument>[0]['saveExports'] = (files, options) => saveOfficeExports(ports, files, options);
  for (const item of documentCatalog<CommandCaller>({
    importFiles: (input, caller) => importOfficeFiles(ports, input, caller.actor, caller.chatScope, (reference) => requireSource(ports, caller, reference)),
    saveChat: (input, caller) => saveChatDocument(ports, input, caller.chatScope, caller.signal ?? new AbortController().signal),
    saveLocal: (input) => saveLocalDocument(ports, input),
    exportChat: (input, caller) => exportChatDocument({ ...ports, saveExports }, input, caller.chatScope, caller.signal ?? new AbortController().signal),
    exportLocal: (input) => ports.editors.exportFile(input).then(({ file }) => file),
  })) registry.register(item);
}
export function buildEmbeddedTools(ports: Ports) {
  const editor = { ...ports, patchDocument, readDocument, bounds, readRange, scopedCommand: scopedRecordCommand };
  const office = officeCatalog<CommandCaller>({ ...ports, chatRun, editorScope: (runId) => {
    const scope = ports.scopeForRun(runId);
    if (!scope) return;
    const workspace = scope.workspace;
    return { activeOfficeId: scope.activeOfficeId, liveDocument: scope.liveDocument,
      activate: (page, id) => {
        // The editor can become ready after the workspace has moved or the run has ended.
        if (ports.scopeForRun(runId) !== scope || scope.workspace !== workspace) return;
        updateRunWorkspace(scope, { page, recordId: id });
      } };
  }, undo: (kind) => embeddedEdits(editor, kind)(kind === 'Document' ? 'doc.undo' : 'sheet.undo', 'Undo the most recent saved operation using the current revision.') });
  return [...sheetTools(editor), ...documentReadCommands<CommandCaller>({ chatRun, read: (input, runId, signal) =>
    readOfficeDocument(editor, input, runId, signal), edit: embeddedEdits(editor, 'Document') }), ...office];
}
