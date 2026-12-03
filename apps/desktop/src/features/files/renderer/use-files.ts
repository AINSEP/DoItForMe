import { useCallback, useEffect, useRef, useState } from 'react';
import type { DifmBridge } from '../../../contracts/bridge.ts';
import type { FilesSnapshot } from '../contracts/index.ts';

export type FilesPorts = Pick<DifmBridge, 'library' | 'pdf' | 'views' | 'decks' | 'design' | 'notes'> & { files: NonNullable<DifmBridge['files']> };

export function errorText(error: unknown) {
  return error instanceof Error && error.message ? error.message : 'Files is unavailable.';
}

/** The whole snapshot, reloaded whenever Files or any item source reports a change. */
export function useFilesSnapshot(ports: FilesPorts) {
  const [snapshot, setSnapshot] = useState<FilesSnapshot>();
  const [error, setError] = useState('');
  const pending = useRef(0);
  const refresh = useCallback(async () => {
    const ticket = ++pending.current;
    try {
      const value = await ports.files.request({ type: 'snapshot' });
      if (ticket === pending.current) { setSnapshot(value); setError(''); }
    } catch (failure) {
      if (ticket === pending.current) setError(errorText(failure));
    }
  }, [ports.files]);
  useEffect(() => {
    void refresh();
    let timer: ReturnType<typeof setTimeout> | undefined;
    const listener = () => { clearTimeout(timer); timer = setTimeout(() => void refresh(), 120); };
    const stops = [ports.files.onChanged({ listener }), ports.library.onChanged({ listener }),
      ports.views?.onChanged({ listener }), ports.decks?.onChanged({ listener }), ports.design?.onChanged({ listener })];
    return () => { clearTimeout(timer); for (const stop of stops) stop?.(); };
  }, [ports, refresh]);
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
    catch (failure) { setError(errorText(failure)); setStatus(''); }
    finally { working.current = false; setBusy(false); }
  }, []);
  return { busy, error, status, run, clear: () => { setError(''); setStatus(''); } };
}
