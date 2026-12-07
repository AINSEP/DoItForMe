import { officeHref } from '../../../contracts/office.ts';
import { useEffect, useMemo, useState, useSyncExternalStore } from 'react';
import { noteId, type NoteLink } from '@difm/notes';
import type { EditorImageSource } from '@difm/editor';
import { sourceReference, type NotesBridge, type SourceRef } from '../../../contracts/notes.ts';
import type { LibraryBridge } from '../../../contracts/library.ts';
import { readBridge } from '../../bridge.ts';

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

export function linkHref({ kind, id }: NoteLink | SourceRef) {
  switch (kind) {
    case 'task': return `#/tasks/${id}`;
    case 'note': return officeHref({ id, kind: 'Document' });
    case 'pdf': return `#/library/${id}?tab=documents`;
    case 'library':
    case 'document': return `#/library/${id}`;
  }
}

export function notesError({ error }: { error: unknown }) {
  return error instanceof Error ? error.message.replace(/^Error invoking remote method '[^']+': (?:\w*Error: )?/u, '') : 'The operation could not finish.';
}

export function useNotesRead<T>({ bridge, read, live = true }: { bridge: Pick<NotesBridge, 'onChanged'> | undefined; read: () => Promise<T>; live?: boolean }) {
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
    const unsubscribe = live ? bridge?.onChanged({ listener: refresh }) : undefined;
    return () => { active = false; unsubscribe?.(); };
  }, [bridge, live, read]);
  return result?.read === read ? result : undefined;
}

async function readEditorImages(bridge: NotesBridge, library?: LibraryBridge) {
  const [current, legacy] = await Promise.allSettled([
    library?.request({ type: 'list', filter: { kinds: ['image'], limit: 100 } }),
    bridge.listLibrary({ query: '' }),
  ]);
  const images = new Map<string, { id: string; label: string }>();
  if (current.status === 'fulfilled') {
    for (const { id, name } of current.value?.items ?? []) images.set(id, { id, label: name });
  }
  if (legacy.status === 'fulfilled') {
    for (const { id, title, image } of legacy.value) if (image && !images.has(id)) images.set(id, { id, label: title });
  }
  return [...images.values()];
}

function readThumbnailUrl(bytes: Uint8Array) {
  return new Promise<string | undefined>((resolve) => {
    const reader = new FileReader();
    reader.onload = () => resolve(typeof reader.result === 'string' ? reader.result : undefined);
    reader.onerror = () => resolve(undefined);
    reader.readAsDataURL(new Blob([new Uint8Array(bytes)], { type: 'image/jpeg' }));
  });
}

function editorImageResolver(bridge: NotesBridge, library?: LibraryBridge): EditorImageSource['resolve'] {
  return async ({ id }) => {
    const preview = await library?.request({ type: 'preview', id }).catch(() => undefined);
    const image = preview?.thumbnail && await readThumbnailUrl(preview.thumbnail);
    return image ?? bridge.image({ id });
  };
}

export function useImageSource({ bridge }: { bridge: NotesBridge | undefined }): EditorImageSource | undefined {
  const library = readBridge({ win: window })?.library;
  const [entries, setEntries] = useState<EditorImageSource['images']>([]);
  useEffect(() => {
    if (!bridge) return;
    let active = true;
    let version = 0;
    const refresh = () => {
      const request = ++version;
      void readEditorImages(bridge, library).then((images) => {
        if (active && version === request) setEntries(images);
      });
    };
    refresh();
    const unsubscribeNotes = bridge.onChanged({ listener: refresh });
    const unsubscribeLibrary = library?.onChanged({ listener: refresh });
    return () => { active = false; unsubscribeNotes(); unsubscribeLibrary?.(); };
  }, [bridge, library]);
  const resolve = useMemo(() => bridge && editorImageResolver(bridge, library), [bridge, library]);
  return useMemo(() => resolve ? { images: entries, resolve } : undefined, [resolve, entries]);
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
