import { useState } from 'react';
import type { EditorUi, WorkbookGrid } from './editor-ports.ts';

/** Why a workbook cannot be saved: as it was opened, after an edit, or an old edit a newer version passed. */
export type TooLarge = '' | 'opened' | 'unsaved' | 'stale';

const gridChars = 6_000_000;
/** Changes too large to save, kept while the app is open so that leaving the file does not drop them. */
const kept = new Map<string, { revision: number; grid: string }>();

export function useSheetLimit(key: string, revision: number) {
  const [tooLarge, setTooLarge] = useState<TooLarge>('');
  const [plain, setPlain] = useState(false);
  return {
    tooLarge, plain,
    /** True when this capture must not be sent, keeping it for the next visit. */
    refuse(capture: string) {
      if (tooLarge === 'stale') return true;
      const refused = capture.length > gridChars;
      if (refused) kept.set(key, { revision, grid: capture });
      else kept.delete(key);
      setTooLarge(refused ? 'unsaved' : '');
      return refused;
    },
    restore: () => kept.get(key)?.grid,
    discard: () => { kept.delete(key); },
    /** Report on a grid that has just mounted. True when it holds changes that are not saved. */
    mounted(grid: WorkbookGrid) {
      setPlain(grid.stylesOmitted);
      const held = kept.get(key);
      if (!held) {
        setTooLarge(grid.capture().length > gridChars ? 'opened' : '');
        return false;
      }
      // Never save over a version written since: show the old changes once, to be taken out.
      if (held.revision !== revision) kept.delete(key);
      setTooLarge(held.revision === revision ? 'unsaved' : 'stale');
      return true;
    },
  };
}

export type SheetLimit = ReturnType<typeof useSheetLimit>;

const messages: Record<Exclude<TooLarge, ''>, string> = {
  opened: 'This workbook is too large to save, so changes made here cannot be kept. Split the file into smaller workbooks before editing it.',
  unsaved: 'This workbook is too large to save. Your changes since the last save are only on screen. Delete rows or columns you do not need until it saves, or use Export workbook to download each tab as CSV.',
  stale: 'A newer version of this workbook was saved, so these earlier changes cannot be saved. Use Export workbook to download each tab as CSV. Opening the file again shows the newer version.',
};

export function SheetNotices({ limit: { tooLarge, plain }, t }: { limit: SheetLimit; t: EditorUi['t'] }) {
  return <>
    {plain && <p className="difm-sheet-notice" role="status">{t('This workbook is too large to load its styles. Its values and merged cells are here and edits are saved. Exports keep the file’s styles in their original cells, so they do not follow rows or columns you move. To edit with styles, split the file into smaller workbooks.')}</p>}
    {tooLarge && <p className="difm-sheet-notice" role="alert">{t(messages[tooLarge])}</p>}
  </>;
}
