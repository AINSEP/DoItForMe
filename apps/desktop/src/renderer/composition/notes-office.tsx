import { openRoute } from '@difm/contracts/route-location';
import { lazy, useMemo, type ComponentProps, type ReactNode } from 'react';
import { Backlinks as Links, NoteEditor as Editor, TaskArtifactDraft as Draft, type NotesUi } from '@jini-ai/office/notes/react';
import { useI18n, useT } from '@jini-ai/ui';
import { noteDraft, type NoteLink, type NotesMutation, type NotesOperations, type OfficeCatalogPort, type OfficeCommand, type OfficeDocumentsSlot, type OfficeReply, type OfficeKind } from '@difm/contracts';
import { loadNoteTextEditor, loadNotesPage, loadOfficePage, loadOfficeFile, type OfficeUi } from '@difm/notes-office/react';
import type { LibraryBridge } from '../../contracts/library.ts';
import type { ViewsBridge } from '../../contracts/views.ts';
import { pageEntity, pageTab } from '../shared/page-context-marks.ts';
import { invoke } from '../bridge.ts';
import { agentControl } from '../page-publication.ts';
import { describeError } from '../views/live-data.ts';
import { PageDialog } from '../views/PageDialog.tsx';
import { Glyph, IconButton } from '../shared/IconButton.tsx';
import { PageHeading, EmptyState } from '../shared/PageLayout.tsx';
import { WorkspaceConfirmation } from '../shared/WorkspaceDialog.tsx';
import { copySource, linkHref, notesError, useImageSource, useNotesRead, useRecordId } from '../shared/notes.ts';
import { usePageTab } from '../hooks/use-page-tab.ts';
import { useOfficeDrop, FileDropHint, ImportButton } from './office-drop.ts';
import { useOfficeList, useOpenOffice } from './office-query.ts';
import { guardClose, keepLeftBody, onLeaveSave } from '../shared/note-saves.ts';

const returnTo = (href: string) => { openRoute(href); };

function mutateNote(input: NotesMutation) {
  // Said in the app's words; the store would refuse it with its own.
  if ('tags' in input && !noteDraft.shape.tags.safeParse(input.tags).success) throw new Error('Use up to 30 tags, each no longer than 48 characters.');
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

const NoteTextEditor = lazy(loadNoteTextEditor);

const notesUi = {
  useT, useI18n, useNotesRead, useImageSource, useRecordId, notesError, copySource, linkHref,
  mutateNote, editTaskDraft: (input) => invoke('task.editDraft', input),
  pageEntity, navigate: returnTo, Glyph, IconButton, PageHeading, EmptyState, PageDialog, WorkspaceConfirmation,
  RichTextEditor: NoteTextEditor, guardClose, onLeaveSave,
} satisfies NotesUi;

const officeUi = (library?: LibraryBridge): OfficeUi => ({
  ...notesUi, runOffice, agentControl, pageTab, usePageTab, describeError, useOpenOffice, FileDropHint, ImportButton,
  useOfficeList: (input) => useOfficeList(input, library),
  useOfficeDrop: (input) => useOfficeDrop({ ...input, library }),
});

const Notes = lazy(loadNotesPage);
const List = lazy(loadOfficePage);
const OfficeFile = lazy(loadOfficeFile);

export function NotesPage({ bridge }: { bridge?: NotesOperations }) {
  return <Notes bridge={bridge} ui={notesUi} />;
}

export function NoteEditor(props: Omit<ComponentProps<typeof Editor>, 'ui' | 'onLeave'>) {
  return <Editor {...props} ui={notesUi} onLeave={(saving, { draft }) => keepLeftBody(saving, draft.body)} />;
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
