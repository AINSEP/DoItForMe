import { diagnostic } from '../i18n/diagnostics.ts';
import type { Translate } from '../i18n/index.ts';
import type { LibraryBridge, LibraryImport } from '../../contracts/library.ts';
import type { PdfBridge } from '../../contracts/pdf.ts';
export { libraryViewActions } from '../bridge.ts';
export type LibrarySurface = { library: LibraryBridge; pdf: PdfBridge };

export function importMessage({ imported, failed }: LibraryImport, t: Translate, locale: string) {
  const summary = t(imported === 1 ? 'Imported {count} file.' : 'Imported {count} files.', { count: imported.toLocaleString(locale) });
  const errors = failed.map(({ name, message }) => t('{name}: {message}', { name, message: diagnostic(message, t, (count) => count.toLocaleString(locale)) })).join(' ');
  return [imported > 0 ? summary : '', errors].filter(Boolean).join(' ');
}
