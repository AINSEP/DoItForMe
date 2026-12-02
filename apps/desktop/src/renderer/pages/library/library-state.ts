import { diagnostic } from '../../i18n/diagnostics.ts';
import type { Translate } from '../../i18n/index.ts';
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

export function importMessage({ imported, failed }: LibraryImport, t: Translate, locale: string) {
  const summary = t(imported === 1 ? 'Imported {count} file.' : 'Imported {count} files.', { count: imported.toLocaleString(locale) });
  const errors = failed.map(({ name, message }) => t('{name}: {message}', { name, message: diagnostic(message, t, (count) => count.toLocaleString(locale)) })).join(' ');
  return [imported > 0 ? summary : '', errors].filter(Boolean).join(' ');
}

export function formatSize({ size }: { size: number }, locale: string) {
  const unit = size < 1024 ? 'byte' : size < 1024 ** 2 ? 'kilobyte' : 'megabyte';
  const divisor = unit === 'byte' ? 1 : unit === 'kilobyte' ? 1024 : 1024 ** 2;
  return new Intl.NumberFormat(locale, { style: 'unit', unit, unitDisplay: 'narrow',
    minimumFractionDigits: divisor === 1 ? 0 : 1, maximumFractionDigits: 1 }).format(size / divisor);
}

export function formatDuration({ seconds }: { seconds: number }, locale: string) {
  const whole = Math.round(seconds);
  const minutes = Math.floor(whole / 60);
  return `${minutes.toLocaleString(locale)}:${(whole % 60).toLocaleString(locale, { minimumIntegerDigits: 2 })}`;
}
