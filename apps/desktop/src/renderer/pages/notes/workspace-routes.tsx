import { useT } from '@jini-ai/ui';
import { lazy, Suspense } from 'react';
import type { NotesBridge } from '../../../contracts/notes.ts';
import { NotesPage } from '../../composition/notes-office.tsx';
import { AdminPresentation } from '../../composition/admin-presentation.tsx';

export const noteWorkspaces = {
  notes: NotesPage,
  'action-items': lazy(() => import('../../composition/tasks.tsx').then(({ ActionItemsRoute }) => ({ default: ActionItemsRoute }))),
};

export function renderNoteWorkspace({ id, bridge }: { id: string; bridge?: NotesBridge }) {
  if (!Object.hasOwn(noteWorkspaces, id)) return undefined;
  const Page = noteWorkspaces[id as keyof typeof noteWorkspaces];
  return <AdminPresentation><Suspense fallback={<WorkspaceLoading />}><Page bridge={bridge} /></Suspense></AdminPresentation>;
}


function WorkspaceLoading({ useTranslate = useT }: { useTranslate?: typeof useT }) {
  const t = useTranslate();
  return <p role="status">{t('Loading workspace…')}</p>;
}
