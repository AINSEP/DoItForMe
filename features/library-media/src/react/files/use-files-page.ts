import { useCallback, useEffect, useState } from 'react';
import { viewerSheetSizing } from '@difm/contracts';
import type { FilesSnapshot, FilesView } from '@difm/contracts/files';
import type { FilesActions } from './use-files.js';
import { errorText } from './use-files.js';

const defaults: FilesView = { layout: 'auto', sort: 'name', direction: 'asc', inspector: 'hidden', sheetHeight: viewerSheetSizing.initial, panel: 'hidden', openFiles: [] };

export function useFilesView(files: FilesActions) {
  const [preferences, setPreferences] = useState(defaults);
  const [loaded, setLoaded] = useState(false);
  useEffect(() => {
    let live = true;
    const refresh = () => void files.run({ type: 'view' }).then((view) => {
      if (!live) return;
      setPreferences(view);
      setLoaded(true);
    }, () => undefined);
    refresh();
    const stop = files.onChanged({ listener: refresh });
    return () => { live = false; stop(); };
  }, [files]);
  const update = useCallback(async (input: Partial<FilesView>) => {
    setPreferences(await files.run({ type: 'view', ...input }));
  }, [files]);
  return { preferences, loaded, update };
}

export function useFolderSearch(files: FilesActions, snapshot: FilesSnapshot | undefined, folderId: string | null, query: string, label: string, everywhere: boolean) {
  const [result, setResult] = useState<{ key: string; matches?: FilesSnapshot; error?: string }>();
  const text = query.trim();
  const key = JSON.stringify([folderId, text, label, everywhere]);
  const searching = Boolean(text || label);
  useEffect(() => {
    if (!searching) return;
    let live = true;
    const timer = window.setTimeout(() => {
      void files.run({ type: 'search', folderId, query: text, label: label || undefined, everywhere }).then(
        (matches) => { if (live) setResult({ key, matches }); },
        (failure: unknown) => { if (live) setResult({ key, error: errorText(failure) }); },
      );
    }, 180);
    return () => { live = false; window.clearTimeout(timer); };
  }, [files, snapshot, folderId, text, label, key, everywhere, searching]);
  const current = result?.key === key ? result : undefined;
  return { searching, matches: current?.matches, error: current?.error };
}
