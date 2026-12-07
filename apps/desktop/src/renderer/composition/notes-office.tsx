import { lazy, useMemo, type ComponentProps, type ReactNode } from 'react';
import { useI18n, useT } from '@jini-ai/ui';
import { type NoteLink, type NotesMutation, type NotesOperations, type OfficeCatalogPort, type OfficeCommand, type OfficeDocumentsSlot, type OfficeReply, type OfficeKind } from '@difm/contracts';
import { Backlinks as Links, NoteEditor as Editor, type EditorProps, type NotesUi, type OfficeUi } from '@difm/notes-office/react';
import type { LibraryBridge } from '../../contracts/library.ts';
import type { ViewsBridge } from '../../contracts/views.ts';
import { pageEntity, pageTab } from '../../features/first-call/renderer/index.ts';
import { invoke } from '../bridge.ts';
import { agentControl } from '../page-publication.ts';
import { describeError } from '../views/live-data.ts';
import { PageDialog } from '../views/PageDialog.tsx';
import { Glyph, IconButton } from '../shared/IconButton.tsx';
import { PageHeading, EmptyState } from '../shared/PageLayout.tsx';
import { WorkspaceConfirmation } from '../shared/WorkspaceDialog.tsx';
import { copySource, linkHref, notesError, useImageSource, useNotesRead, useRecordId } from '../shared/notes.ts';
import { useOfficeDrop, FileDropHint } from './office-drop.ts';
import { useOfficeList, useOpenOffice } from './office-query.ts';

const returnTo = (href: string) => { location.hash = href; };

function mutateNote(input: NotesMutation) {
  switch (input.operation) {
    case 'create': {
      const { operation: _operation, ...draft } = input;
      return invoke('note.create', draft);
    }
    case 'update': {
      const { operation: _operation, ...draft } = input;
      return invoke('note.update', draft);
    }
    case 'remove': return invoke('note.remove', { id: input.id, revision: input.revision });
  }
}

async function runOffice<T extends OfficeCommand>(command: T): Promise<OfficeReply<T>> {
  return await invoke('view.office', { type: 'office', command }) as OfficeReply<T>;
}

const notesUi: NotesUi = {
  useT, useI18n, useNotesRead, useImageSource, useRecordId, notesError, copySource, linkHref,
  mutateNote, editTaskDraft: (input) => invoke('task.editDraft', input),
  pageEntity, navigate: returnTo, Glyph, IconButton, PageHeading, EmptyState, PageDialog, WorkspaceConfirmation,
};

const officeUi = (library?: LibraryBridge): OfficeUi => ({
  ...notesUi, runOffice, agentControl, pageTab, describeError, useOpenOffice, FileDropHint,
  useOfficeList: (input) => useOfficeList(input, library),
  useOfficeDrop: (input) => useOfficeDrop({ ...input, library }),
});

const Notes = lazy(() => import('@difm/notes-office/react').then((m) => ({ default: m.NotesPage })));
const Draft = lazy(() => import('@difm/notes-office/react').then((m) => ({ default: m.TaskArtifactDraft })));
const List = lazy(() => import('@difm/notes-office/react').then((m) => ({ default: m.OfficePage })));
const OfficeFile = lazy(() => import('@difm/notes-office/react').then((m) => ({ default: m.OfficeFileEditor })));

export function NotesPage({ bridge }: { bridge?: NotesOperations }) {
  return <Notes bridge={bridge} ui={notesUi} />;
}

export function NoteEditor(props: Omit<EditorProps, 'ui'>) {
  return <Editor {...props} ui={notesUi} />;
}

export function openSavedNote({ id }: { id: string }) {
  returnTo(linkHref({ kind: 'note', id }));
}

export function Backlinks({ bridge, link }: { bridge: NotesOperations; link: NoteLink }) {
  return <Links bridge={bridge} link={link} ui={notesUi} />;
}

export function TaskArtifactDraft(props: Omit<ComponentProps<typeof Draft>, 'ui'>) {
  return <Draft {...props} ui={notesUi} />;
}

function useOfficePort(bridge: ViewsBridge): OfficeCatalogPort {
  return useMemo(() => ({
    list: runOffice,
    onChanged: (input) => bridge.onChanged(input),
  }), [bridge]);
}

export function OfficePage({ kind, bridge, library }: { kind: OfficeKind; bridge: ViewsBridge; library?: LibraryBridge }) {
  const port = useOfficePort(bridge);
  const ui = useMemo(() => officeUi(library), [library]);
  return <List kind={kind} bridge={port} ui={ui} hasLibrary={Boolean(library)} />;
}

export function OfficeFileEditor({ notes, editor, ...props }: {
  notes?: NotesOperations; editor: OfficeDocumentsSlot<ReactNode>; id: string; libraryId?: string; onOpen: (id: string) => void;
}) {
  const ui = useMemo(() => officeUi(), []);
  return <OfficeFile {...props} notes={notes} ui={ui} editor={editor} />;
}
