import { CommandRefusal } from '@difm/commands';
import { createNodeGuardedHttpPorts } from '@jini-ai/platform/http/guarded';
import { bindPublicImage } from '../../adapters/public-web.ts';
import { documentCatalog, documentReadCommands, officeCatalog } from '@difm/notes-office/tools';
import { workspaceFileGrants } from '../../workspace-files.ts';
import { visibleItem } from '@difm/library-media/tools';
import { libraryItem } from './library-files.ts';
import { chatRun, type OfficeSession } from '@difm/contracts';
import { scopedRecordCommand } from '../../commands/scoped.ts';
import { embeddedEdits, exportChatDocument, importOfficeFiles, insertDocumentImage, readOfficeDocument, saveChatDocument, saveLocalDocument, sheetTools } from '@difm/views-design/tools';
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
  const readImage = bindPublicImage(createNodeGuardedHttpPorts({}));
  const imageEditor = { ...ports, patchDocument, bounds, readRange, readImage };
  for (const item of documentCatalog<CommandCaller>({
    importFiles: (input, caller) => importOfficeFiles(ports, input, caller.actor, caller.chatScope, (reference) => requireSource(ports, caller, reference)),
    insertImage: (input, caller) => insertDocumentImage(imageEditor, input, caller.chatScope, caller.signal ?? new AbortController().signal),
    readImage: ({ url }, caller) => readImage({ url, signal: caller.signal }),
    saveChat: (input, caller) => saveChatDocument(ports, input, caller.chatScope, caller.signal ?? new AbortController().signal),
    saveLocal: (input) => saveLocalDocument(ports, input),
    exportChat: (input, caller) => exportChatDocument({ ...ports, saveExports }, input, caller.chatScope, caller.signal ?? new AbortController().signal),
    exportLocal: (input) => ports.editors.exportFile(input).then(({ file }) => file),
  })) registry.register(item);
}
const undoDescriptions = {
  Document: 'Undo the latest saved change to an Office Document at its current revision.\nUse when: Taking back the most recent edit to an Office Document.\nDon\'t use when: Undoing a spreadsheet change — use sheet.undo instead; undoing a slide deck change — use deck.undo instead.\nArguments: Required current revision (from doc.read or the last edit) and optional target (id/officeId/node).\nReturns: Object with id (and officeId or node), new revision, pending, and undoable (whether an earlier change can still be undone).\nSide effects: Restores the previous content as a new revision.\nFails when: Throws CommandRefusal with code INPUT if there is nothing to undo or the revision is stale, BUSY while undoing, or UNAVAILABLE if disabled.\nKeywords: undo document edit, revert doc change, take back document edit. Examples: "Undo the last change to this document"; "Put this doc back how it was before that edit".',
  Spreadsheet: 'Undo the latest saved change to a spreadsheet at its current revision.\nUse when: Taking back the most recent edit to a spreadsheet.\nDon\'t use when: Undoing a document change — use doc.undo instead; undoing a slide deck change — use deck.undo instead.\nArguments: Required current revision (from sheet.read_range or the last edit) and optional target (id/officeId/node).\nReturns: Object with id (and officeId or node), new revision, pending, and undoable (whether an earlier change can still be undone).\nSide effects: Restores the previous content as a new revision.\nFails when: Throws CommandRefusal with code INPUT if there is nothing to undo or the revision is stale, BUSY while undoing, or UNAVAILABLE if disabled.\nKeywords: undo spreadsheet edit, revert cells, take back sheet change. Examples: "Undo the last change to this spreadsheet"; "Put those cells back how they were before that edit".',
};

function editorScope({ scopeForRun }: Pick<Ports, 'scopeForRun'>, runId: string) {
  const scope = scopeForRun(runId);
  if (!scope) return;
  const changedAt = scope.workspaceChangedAt;
  const assertCurrent = () => {
    // The catalog and renderer can both yield while an Office file is opening.
    if (scopeForRun(runId) !== scope || scope.workspaceChangedAt !== changedAt) {
      throw new CommandRefusal('INPUT', 'The chat run or workspace changed while opening this Office file.');
    }
  };
  return {
    activeOfficeId: scope.activeOfficeId, liveDocument: scope.liveDocument, assertCurrent,
    activate: (page: 'office-docs' | 'office-sheets', id: string) => {
      assertCurrent();
      updateRunWorkspace(scope, { page, recordId: id });
    },
  };
}

export function buildEmbeddedTools(ports: Ports) {
  const editor = { ...ports, patchDocument, readDocument, bounds, readRange, scopedCommand: scopedRecordCommand };
  const office = officeCatalog<CommandCaller>({ ...ports, chatRun, editorScope: (runId) => editorScope(ports, runId),
    undo: (kind) => embeddedEdits(editor, kind)(kind === 'Document' ? 'doc.undo' : 'sheet.undo', undoDescriptions[kind]) });
  return [...sheetTools(editor), ...documentReadCommands<CommandCaller>({ chatRun, read: (input, runId, signal) =>
    readOfficeDocument(editor, input, runId, signal), edit: embeddedEdits(editor, 'Document') }), ...office];
}
