import { officeHref } from '../../../contracts/office.ts';
import { useEffect, useMemo, useState, useSyncExternalStore } from 'react';
import { noteId, type NoteLink } from '@difm/notes';
import type { EditorImageSource } from '@difm/editor';
import { sourceReference, type NotesBridge, type SourceRef } from '../../../contracts/notes.ts';

function subscribeHash(listener: () => void) {
  window.addEventListener('hashchange', listener);
  return () => window.removeEventListener('hashchange', listener);
}

export function usePageHash() {
  return useSyncExternalStore(subscribeHash, () => location.hash);
}

export function useRecordId({ route }: { route: string }) {
  const hash = usePageHash();
  const [panel, candidate] = hash.replace(/^#\//u, '').split('/');
  return panel === route && noteId.safeParse(candidate).success ? candidate : undefined;
}

export function linkHref({ kind, id }: NoteLink) {
  switch (kind) {
    case 'task': return `#/tasks/${id}`;
    case 'note': return officeHref({ id, kind: 'Document' });
    case 'pdf': return `#/pdfs/${id}`;
    case 'document': return `#/library/${id}`;
  }
}

export function notesError({ error }: { error: unknown }) {
  return error instanceof Error ? error.message.replace(/^Error invoking remote method '[^']+': (?:\w*Error: )?/u, '') : 'The operation could not finish.';
}

export function useNotesRead<T>({ bridge, read, live = true }: { bridge: NotesBridge; read: () => Promise<T>; live?: boolean }) {
  const [result, setResult] = useState<{ read: typeof read; value?: T; error?: string }>();
  useEffect(() => {
    let generation = 0;
    let active = true;
    const refresh = () => {
      const current = ++generation;
      const publish = (payload: { value?: T; error?: string }) => {
        if (active && current === generation) setResult({ read, ...payload });
      };
      void read().then((value) => publish({ value }), (error: unknown) => publish({ error: notesError({ error }) }));
    };
    refresh();
    const unsubscribe = live ? bridge.onChanged({ listener: refresh }) : undefined;
    return () => { active = false; unsubscribe?.(); };
  }, [bridge, live, read]);
  return result?.read === read ? result : undefined;
}

export function useImageSource({ bridge }: { bridge: NotesBridge | undefined }): EditorImageSource | undefined {
  const [entries, setEntries] = useState<EditorImageSource['images']>([]);
  useEffect(() => {
    if (!bridge) return;
    let active = true;
    const refresh = () => void bridge.listLibrary({ query: '' }).then((items) => {
      if (active) setEntries(items.filter(({ image }) => image).map(({ id, title }) => ({ id, label: title })));
    }, () => { if (active) setEntries([]); });
    refresh();
    const unsubscribe = bridge.onChanged({ listener: refresh });
    return () => { active = false; unsubscribe(); };
  }, [bridge]);
  return useMemo(() => bridge ? { images: entries, resolve: bridge.image } : undefined, [bridge, entries]);
}

export type CopySourceOutcome = { copied: boolean; reference: string };

export async function copySource({ source }: { source: SourceRef }): Promise<CopySourceOutcome> {
  const reference = sourceReference(source);
  try {
    await navigator.clipboard.writeText(reference);
    return { copied: true, reference };
  } catch {
    return { copied: false, reference };
  }
}
