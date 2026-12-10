import { useCallback, useEffect, useRef, useState } from 'react';
import type { DecksBridge, DesignBridge, NotesOperations, PdfBridge, ViewsBridge } from '@difm/contracts';
import type { FilesBridge, FilesSnapshot } from '@difm/contracts/files';
import type { LibraryBridge, LibraryViewActions } from '../library-state.js';

export type FilesActions = {
  run: FilesBridge<File>['request'];
  upload: FilesBridge<File>['drop'];
  onChanged: FilesBridge<File>['onChanged'];
};

export type FilesPorts = {
  files: FilesActions;
  library: LibraryBridge;
  libraryActions: LibraryViewActions;
  pdf: Pick<PdfBridge, 'list' | 'onChanged' | 'view'>;
  views?: Pick<ViewsBridge, 'onChanged'>;
  decks?: Pick<DecksBridge, 'onChanged'>;
  design?: Pick<DesignBridge, 'onChanged'>;
  notes?: Pick<NotesOperations, 'onChanged'>;
};

export function errorText(error: unknown) {
  return error instanceof Error && error.message ? error.message : 'Files is unavailable.';
}

/** The whole snapshot, reloaded whenever Files or any item source reports a change. */
export function useFilesSnapshot({ files, library, views, decks, design }: FilesPorts) {
  const [snapshot, setSnapshot] = useState<FilesSnapshot>();
  const [error, setError] = useState('');
  const pending = useRef(0);
  const refresh = useCallback(async () => {
    const ticket = ++pending.current;
    try {
      const value = await files.run({ type: 'snapshot' });
      if (ticket === pending.current) { setSnapshot(value); setError(''); }
    } catch (failure) {
      if (ticket === pending.current) setError(errorText(failure));
    }
  }, [files]);
  useEffect(() => {
    void refresh();
    let timer: ReturnType<typeof setTimeout> | undefined;
    const listener = () => { clearTimeout(timer); timer = setTimeout(() => void refresh(), 120); };
    const stops = [files.onChanged({ listener }), library.onChanged({ listener }),
      views?.onChanged({ listener }), decks?.onChanged({ listener }), design?.onChanged({ listener })];
    return () => { clearTimeout(timer); for (const stop of stops) stop?.(); };
  }, [files, library, views, decks, design, refresh]);
  return { snapshot, error, refresh };
}

/** Runs one user action at a time and reports its failure or a short status line. */
export function useFileAction() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [status, setStatus] = useState('');
  const working = useRef(false);
  const run = useCallback(async (work: () => Promise<string | void>) => {
    if (working.current) return;
    working.current = true;
    setBusy(true);
    setError('');
    setStatus('');
    try { setStatus((await work()) ?? ''); }
    catch (failure) {
      const message = errorText(failure);
      setError(message);
    }
    finally { working.current = false; setBusy(false); }
  }, []);
  return { busy, error, status, run, clear: () => { setError(''); setStatus(''); } };
}
