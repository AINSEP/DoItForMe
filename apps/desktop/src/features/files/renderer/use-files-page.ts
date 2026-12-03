import { useCallback, useEffect, useState } from 'react';
import type { FilesBridge, FilesSnapshot, FilesView } from '../contracts/index.ts';
import { errorText } from './use-files.ts';

const defaults: FilesView = { sort: 'name', direction: 'asc', inspector: 'hidden', panel: 'hidden' };

export function useFilesView(files: FilesBridge) {
  const [preferences, setPreferences] = useState(defaults);
  useEffect(() => {
    let live = true;
    const refresh = () => void files.request({ type: 'view' }).then((view) => {
      if (live) setPreferences(view);
    }, () => undefined);
    refresh();
    const stop = files.onChanged({ listener: refresh });
    return () => { live = false; stop(); };
  }, [files]);
  const update = useCallback(async (input: Partial<FilesView>) => {
    setPreferences(await files.request({ type: 'view', ...input }));
  }, [files]);
  return { preferences, update };
}

export function useFolderSearch(files: FilesBridge, snapshot: FilesSnapshot | undefined, folderId: string | null, query: string, label: string, everywhere: boolean) {
  const [result, setResult] = useState<{ key: string; matches?: FilesSnapshot; error?: string }>();
  const text = query.trim();
  const key = JSON.stringify([folderId, text, label, everywhere]);
  const searching = Boolean(text || label);
  useEffect(() => {
    if (!searching) return;
    let live = true;
    const timer = window.setTimeout(() => {
      void files.request({ type: 'search', folderId, query: text, label: label || undefined, everywhere }).then(
        (matches) => { if (live) setResult({ key, matches }); },
        (failure: unknown) => { if (live) setResult({ key, error: errorText(failure) }); },
      );
    }, 180);
    return () => { live = false; window.clearTimeout(timer); };
  }, [files, snapshot, folderId, text, label, key, everywhere, searching]);
  const current = result?.key === key ? result : undefined;
  return { searching, matches: current?.matches, error: current?.error };
}
