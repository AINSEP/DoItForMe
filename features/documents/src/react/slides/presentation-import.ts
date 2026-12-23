import type { LibraryImport } from '@difm/contracts';
import type { DocumentsUi } from '../ports.js';

type Ports = {
  drop: (file: File) => Promise<LibraryImport>;
  importDeck: DocumentsUi['importDeck'];
  describe: DocumentsUi['libraryError'];
};
type Formats = { t: ReturnType<DocumentsUi['useT']>; number: (value: number) => string };

/** Saves each file and opens it as a deck. A file that cannot be opened never stops the others. */
export async function openPresentations({ drop, importDeck, describe }: Ports, files: readonly File[]) {
  const result: LibraryImport = { imported: 0, failed: [] };
  const decks: Awaited<ReturnType<DocumentsUi['importDeck']>>[] = [];
  const unopened: { name: string; reason: string }[] = [];
  for (const file of files) {
    const saved = await drop(file);
    result.imported += saved.imported;
    result.failed.push(...saved.failed);
    for (const id of saved.ids ?? []) {
      try { decks.push(await importDeck(`LIB:${id}`)); }
      catch (error) { unopened.push({ name: file.name, reason: describe({ error }) }); }
    }
  }
  return { result, decks, unopened };
}

/** What the person has to know beyond the count of saved files. */
export function presentationNotes({ decks, unopened }: Awaited<ReturnType<typeof openPresentations>>, { t, number }: Formats) {
  const omitted = decks.reduce((count, deck) => count + (deck.omitted ?? 0), 0);
  const notes = omitted ? [t(omitted === 1 ? '{count} chart, drawing or picture could not be imported.'
    : '{count} charts, drawings or pictures could not be imported.', { count: number(omitted) })] : [];
  if (!unopened.length) return notes;
  const names = unopened.map(({ name }) => name).join(', ');
  return [...notes, t('Could not open as slides: {names}. The files are still in the Library.', { names }),
    ...new Set(unopened.map(({ reason }) => reason))];
}
