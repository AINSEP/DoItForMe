import { useRef, useState } from 'react';
import type { LibraryBridge, LibraryImport } from '../../../contracts/library.ts';
import type { OfficeKind } from '../../../contracts/office.ts';
import { FileDropHint, useFileDrop } from '../../components/FileDrop.tsx';
import { dropLibraryFiles, invoke } from '../../bridge.ts';
import { useFormats } from '../../i18n/index.ts';
import { libraryError } from '../library/library-state.ts';

export { FileDropHint };
export const docsDropLabel = 'Drop DOCX, Markdown, text, PDF or image files';
export const sheetsDropLabel = 'Drop XLSX or CSV files';

const isDocument = (file: File) => /\.(docx|md|markdown|txt|pdf|png|jpe?g|gif|webp|bmp|tiff?|avif|heic)$/iu.test(file.name) || file.type.startsWith('image/');
const isWorkbook = (file: File) => /\.(xlsx|csv)$/iu.test(file.name);

type Target = { id: string; node?: string; revision: number };
type ImportOptions = { library?: LibraryBridge; kind: OfficeKind; target?: Target; blocked?: boolean; changed?: () => void };
type Formats = ReturnType<typeof useFormats>;

async function importOfficeFiles({ library, kind, target }: ImportOptions, files: File[], { t, number }: Formats) {
  const accepted = files.filter(kind === 'Document' ? isDocument : isWorkbook);
  if (!accepted.length) throw new Error(kind === 'Document' ? docsDropLabel : sheetsDropLabel);
  const result = await dropLibraryFiles(library!, accepted);
  const sources = (result.ids ?? []).map((id) => 'LIB:' + id);
  if (sources.length && kind === 'Document') {
    await invoke('doc.import_files', target ? { mode: 'append', target, sources } : { mode: 'create', sources });
  }
  return importResult(result, Boolean(target && kind === 'Document'), accepted.length !== files.length, { t, number });
}

function importResult(result: LibraryImport, appended: boolean, skipped: boolean, { t, number }: Pick<Formats, 't' | 'number'>) {
  const count = result.imported;
  const label = appended ? (count === 1 ? 'Added {count} file to this document.' : 'Added {count} files to this document.')
    : (count === 1 ? 'Imported {count} file.' : 'Imported {count} files.');
  const issues = result.failed.map(({ name, message }) => `${name} · ${t(message)}`);
  if (skipped) issues.push(t('Skipped unsupported files.'));
  return { status: result.imported ? t(label, { count: number(result.imported) }) : '', error: issues.join(' ') };
}

export function useOfficeDrop(options: ImportOptions) {
  const format = useFormats();
  const lock = useRef(false);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState({ status: '', error: '' });
  const receive = async (files: File[]) => {
    if (!options.library || lock.current) return;
    if (options.blocked) {
      setResult({ status: '', error: format.t('Save or review your changes before dropping files here.') });
      return;
    }
    lock.current = true;
    setBusy(true);
    setResult({ status: '', error: '' });
    try {
      const next = await importOfficeFiles(options, files, format);
      if (next.status) options.changed?.();
      setResult(next);
    } catch (error) {
      setResult({ status: '', error: format.t(libraryError({ error })) });
    } finally {
      lock.current = false;
      setBusy(false);
    }
  };
  return { ...useFileDrop((files) => void receive(files), !options.library || busy), busy, ...result };
}
