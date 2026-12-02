import { useT } from '@jini-ai/ui';
import { lazy, Suspense, useState } from 'react';
import { noteId } from '@difm/notes';
import type { DocumentSourceRef, SourceRef } from '../../../contracts/notes.ts';
import type { TaskArtifact } from '../../../contracts/tasks.ts';
import { readBridge } from '../../bridge.ts';
import { Backlinks } from './Backlinks.tsx';
import { linkHref } from './shared.ts';

const DraftEditor = lazy(() => import('./TaskArtifactDraft.tsx'));
const kinds: ReadonlyMap<string, SourceRef['kind']> = new Map([['NOTE', 'note'], ['PDF', 'pdf'], ['DOC', 'document'], ['LIB', 'library']]);

export function TaskFieldValue({ field, value }: { field: string; value: string }) {
  const t = useT();
  const [prefix = '', id] = value.split(':');
  const kind = kinds.get(prefix);
  const sourceId = noteId.safeParse(id);
  if (field !== 'source-reference' || !kind || !sourceId.success) return value;
  return <a href={linkHref({ kind, id: sourceId.data })}>{t('Open source')}</a>;
}

export function RecordBacklinks({ kind, id }: DocumentSourceRef | { kind: 'task'; id: string }) {
  const bridge = readBridge({ win: window })?.notes;
  return bridge ? <Backlinks bridge={bridge} link={{ kind, id }} /> : null;
}

export function TaskArtifactContent({ artifact }: { artifact: TaskArtifact }) {
  const bridge = readBridge({ win: window })?.notes;
  const t = useT();
  const [draft, setDraft] = useState<TaskArtifact>();
  if (draft && bridge) return <Suspense fallback={<p role="status">{t('Loading editor…')}</p>}>
    <DraftEditor artifact={draft} bridge={bridge} close={() => setDraft(undefined)} />
  </Suspense>;
  return <>
    <p className="difm-task-prose">{artifact.content}</p>
    {bridge && artifact.state === 'draft' && !artifact.fileRef && <button type="button" className="difm-button"
      onClick={() => setDraft(artifact)}>{t('Edit draft')}</button>}
  </>;
}
