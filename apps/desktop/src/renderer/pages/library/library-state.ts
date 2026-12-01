import { useEffect, useState } from 'react';
import type { LibraryBridge, LibraryImport } from '../../../contracts/library.ts';
import type { PdfBridge } from '../../../contracts/pdf.ts';

export type LibrarySurface = { library: LibraryBridge; pdf: PdfBridge };

export function libraryError({ error }: { error: unknown }) {
  return error instanceof Error ? error.message.replace(/^Error invoking remote method '[^']+': (?:\w*Error: )?/u, '')
    : 'The Library operation could not finish.';
}

export function useLibraryQuery<T>({ bridge, read }: { bridge: LibraryBridge; read: () => Promise<T> }) {
  const [revision, setRevision] = useState(0);
  const [result, setResult] = useState<{ read: typeof read; data?: T; error?: string }>();
  useEffect(() => bridge.onChanged({ listener: () => setRevision((value) => value + 1) }), [bridge]);
  useEffect(() => {
    let mounted = true;
    void read().then((data) => { if (mounted) setResult({ read, data }); })
      .catch((error: unknown) => { if (mounted) setResult({ read, error: libraryError({ error }) }); });
    return () => { mounted = false; };
  }, [read, revision]);
  return result?.read === read ? result : undefined;
}

export function useLibraryAction() {
  const [status, setStatus] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const run = async ({ work }: { work: () => Promise<string | void> }) => {
    setBusy(true);
    setStatus('');
    setError('');
    try { setStatus(await work() ?? ''); }
    catch (error) { setError(libraryError({ error })); }
    finally { setBusy(false); }
  };
  return { run, status, error, busy };
}

export function importMessage({ imported, failed }: LibraryImport) {
  const summary = imported === 1 ? 'Imported 1 file.' : `Imported ${imported} files.`;
  const errors = failed.map(({ name, message }) => `${name}: ${message}`).join(' ');
  return [imported > 0 ? summary : '', errors].filter(Boolean).join(' ');
}

export function formatSize({ size }: { size: number }) {
  if (size < 1024) return `${size} B`;
  if (size < 1024 ** 2) return `${(size / 1024).toFixed(1)} KB`;
  return `${(size / 1024 ** 2).toFixed(1)} MB`;
}

export function formatDuration({ seconds }: { seconds: number }) {
  const whole = Math.round(seconds);
  const minutes = Math.floor(whole / 60);
  return `${minutes}:${String(whole % 60).padStart(2, '0')}`;
}
