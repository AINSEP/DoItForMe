import { useT } from '@jini-ai/ui';
import { lazy, Suspense } from 'react';
import type { NotesBridge } from '../../../contracts/notes.ts';
import { AdminPresentation } from '../../components/AdminPresentation.tsx';

export const noteWorkspaces = {
  notes: lazy(() => import('./NotesPage.tsx')),
  library: lazy(() => import('../library/LinkedDocumentsPage.tsx')),
  'action-items': lazy(() => import('../action-items/ActionItemsPage.tsx')),
};

export function renderNoteWorkspace({ id, bridge }: { id: string; bridge?: NotesBridge }) {
  if (!Object.hasOwn(noteWorkspaces, id)) return undefined;
  const Page = noteWorkspaces[id as keyof typeof noteWorkspaces];
  return <AdminPresentation><Suspense fallback={<WorkspaceLoading />}><Page bridge={bridge} /></Suspense></AdminPresentation>;
}


function WorkspaceLoading() {
  const t = useT();
  return <p role="status">{t('Loading workspace…')}</p>;
}
