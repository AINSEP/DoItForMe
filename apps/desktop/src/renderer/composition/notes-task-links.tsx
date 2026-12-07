import { useT } from '@jini-ai/ui';
import { lazy, Suspense, useState } from 'react';
import { noteId } from '@difm/contracts';
import type { DocumentSourceRef, SourceRef } from '../../contracts/notes.ts';
import type { TaskArtifact } from '../../contracts/tasks.ts';
import { readBridge } from '../bridge.ts';
import { useFormats } from '../i18n/index.ts';
import { Backlinks } from './notes-office.tsx';
import { linkHref } from '../shared/notes.ts';

const DraftEditor = lazy(() => import('./notes-office.tsx').then(({ TaskArtifactDraft }) => ({ default: TaskArtifactDraft })));
const kinds: ReadonlyMap<string, SourceRef['kind']> = new Map([['NOTE', 'note'], ['PDF', 'pdf'], ['DOC', 'document'], ['LIB', 'library']]);

const priorityLabels: Readonly<Record<string, string>> = {
  low: 'Low priority', normal: 'Normal priority', high: 'High priority',
};
const isoDay = /^\d{4}-\d{2}-\d{2}$/;

export function TaskFieldValue({ field, value }: { field: string; value: string }) {
  const { t, date } = useFormats();
  const [prefix = '', id] = value.split(':');
  const kind = kinds.get(prefix);
  const sourceId = noteId.safeParse(id);
  if (field === 'priority' && priorityLabels[value]) return t(priorityLabels[value]);
  if (field === 'due-date' && isoDay.test(value)) return date(new Date(value + 'T00:00:00'), { dateStyle: 'medium' });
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
