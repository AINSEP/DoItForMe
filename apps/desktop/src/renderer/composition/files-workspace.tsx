import { useT } from '@jini-ai/ui';
import { useCallback, useMemo, type ComponentProps } from 'react';
import { FoldersWorkspace, type FilesUi } from '@difm/library-media/react';
import type { OfficeReply } from '@difm/contracts';
import type { DifmBridge } from '../../contracts/bridge.ts';
import { bindFilesActions, invoke, libraryViewActions } from '../bridge.ts';
import { FileDropHint } from '../components/FileDrop.tsx';
import { FileTools, FileToolsSlot } from '../components/FileTools.tsx';
import { useFormats } from '../i18n/index.ts';
import { clearAssistantObject, selectAssistantObject } from '../shared/assistant-selection.ts';
import { IconButton } from '../shared/IconButton.tsx';
import { DocumentPane } from '../shared/LibraryDocumentPane.tsx';
import { copySource, useNotesRead } from '../shared/notes.ts';
import { EmptyState } from '../shared/PageLayout.tsx';
import { useTaskQuery } from '../shared/task-query.ts';
import { WorkspaceDialog } from '../shared/WorkspaceDialog.tsx';
import { pageContextMarks } from './page-context.ts';

async function copyReference(id: string) {
  const { copied, reference } = await copySource({ source: { kind: 'library', id } });
  return copied ? 'Reference copied.' : reference;
}

const createFile: FilesUi['createFile'] = async ({ kind, title }) => {
  if (kind === 'deck') return `deck:${(await invoke('deck.create', { title })).id}`;
  const command = { type: 'create', kind: kind === 'sheet' ? 'Spreadsheet' : 'Document', title } as const;
  const { id } = await invoke('view.office', { type: 'office', command }) as OfficeReply<typeof command>;
  return `office:${id}`;
};

const uiPorts = {
  FileTools, FileToolsSlot, createFile,
  FileDropHint, EmptyState, IconButton, ScanDialog: WorkspaceDialog, Dialog: WorkspaceDialog, useFormats, useTaskChoices: useTaskQuery,
  invoke, pageContext: pageContextMarks, selectAssistantObject, clearAssistantObject, copyReference,
} satisfies FilesUi;

function LinkedFileDocument({ id, notes, useTHook = useT, useRead = useNotesRead }: {
  id: string; notes: NonNullable<DifmBridge['notes']>; useTHook?: typeof useT; useRead?: typeof useNotesRead;
}) {
  const t = useTHook();
  const read = useCallback(() => notes.getDocument({ id }), [notes, id]);
  const entry = useRead({ bridge: notes, read });
  if (entry?.error) return <p role="alert">{t(entry.error)}</p>;
  return entry?.value ? <DocumentPane bridge={notes} entry={entry.value} copy={copySource} /> : <p role="status">{t('Reading document…')}</p>;
}

export default function FilesWorkspace({ bridge, files, ...props }: Pick<ComponentProps<typeof FoldersWorkspace>, 'tree' | 'session' | 'editors'> & {
  bridge: DifmBridge; files: NonNullable<DifmBridge['files']>;
}) {
  const { library, pdf, views, decks, notes, tasks, chat } = bridge;
  const ui = useMemo((): FilesUi => ({
    ...uiPorts,
    LinkedDocument: notes && (({ id }) => <LinkedFileDocument id={id} notes={notes} />),
  }), [notes]);
  const libraryActions = useMemo(() => libraryViewActions(library), [library]);
  return <FoldersWorkspace {...props} ui={ui} ports={{
    files: bindFilesActions(files), library, libraryActions, pdf, views, decks, notes,
  }} tasks={tasks} conversations={chat.history} />;
}
