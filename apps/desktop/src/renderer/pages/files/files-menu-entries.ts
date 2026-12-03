import type { FileEntry, FileFolder } from '../../../contracts/files.ts';
import { folderColors } from '../../../contracts/files.ts';
import type { Row, SortKey } from './files-model.ts';
import type { ListView } from './files-state.ts';
import type { MenuEntry } from './FilesMenu.tsx';

type Translate = (key: string, values?: Record<string, string | number>) => string;

export type FilesCommands = {
  open: (id: string) => void; look: (id: string) => void; rename: (id: string) => void; duplicate: (key: string) => void;
  moveDialog: (ids: string[]) => void; remove: (ids: string[]) => void; reveal: (entry: FileEntry) => void;
  color: (folder: string, color: string | null) => void; newFolder: () => void; upload: () => void;
  view: (view: ListView) => void; sort: (key: SortKey) => void;
};

const mod = typeof navigator !== 'undefined' && /mac/iu.test(navigator.platform) ? '⌘' : 'Ctrl+';
const colorNames: Record<string, string> = { gray: 'Gray', red: 'Red', orange: 'Orange', yellow: 'Yellow', green: 'Green', blue: 'Blue', purple: 'Purple' };
const appNames: Record<FileEntry['type'], string> = { library: 'Show in Library', office: 'Show in Docs and Sheets', deck: 'Show in Slides', board: 'Show in Design', page: 'Show in Pages' };

function trash(ids: string[], commands: FilesCommands, t: Translate, disabled = false): MenuEntry[] {
  return ['separator', { id: 'trash', label: t('Move to Trash'), icon: 'delete-bin-line', danger: true, disabled, hint: `${mod}⌫`, run: () => commands.remove(ids) }];
}

function folderEntries(folder: FileFolder, id: string, commands: FilesCommands, t: Translate): MenuEntry[] {
  const options = [{ value: null, label: t('No color'), checked: !folder.color },
    ...folderColors.map((color) => ({ value: color, label: t(colorNames[color]!), checked: folder.color === color }))];
  return [
    { id: 'open', label: t('Open'), icon: 'folder-open-line', hint: '↵', run: () => commands.open(id) },
    { id: 'rename', label: t('Rename'), icon: 'edit-line', hint: 'F2', run: () => commands.rename(id) },
    { id: 'move', label: t('Move to…'), icon: 'folder-transfer-line', run: () => commands.moveDialog([id]) },
    'separator',
    { id: 'color', label: t('Folder color'), options, pick: (value) => commands.color(folder.id, value) },
    ...trash([id], commands, t),
  ];
}

function itemEntries(entry: FileEntry, commands: FilesCommands, t: Translate): MenuEntry[] {
  const id = entry.key;
  const entries: MenuEntry[] = [
    { id: 'open', label: t('Open'), icon: 'external-link-line', hint: '↵', run: () => commands.open(id) },
    { id: 'look', label: t('Quick Look'), icon: 'eye-line', hint: t('Space'), run: () => commands.look(id) },
    { id: 'reveal', label: t(appNames[entry.type]), icon: 'arrow-right-up-line', run: () => commands.reveal(entry) },
    'separator',
  ];
  if (entry.can.rename) entries.push({ id: 'rename', label: t('Rename'), icon: 'edit-line', hint: 'F2', run: () => commands.rename(id) });
  if (entry.can.duplicate) entries.push({ id: 'duplicate', label: t('Duplicate'), icon: 'file-copy-line', hint: `${mod}D`, run: () => commands.duplicate(id) });
  entries.push({ id: 'move', label: t('Move to…'), icon: 'folder-transfer-line', run: () => commands.moveDialog([id]) });
  return [...entries, ...trash([id], commands, t, !entry.can.delete)];
}

function backgroundEntries(commands: FilesCommands, t: Translate): MenuEntry[] {
  return [
    { id: 'new-folder', label: t('New folder'), icon: 'folder-add-line', hint: `${mod}⇧N`, run: commands.newFolder },
    { id: 'upload', label: t('Upload files…'), icon: 'upload-2-line', run: commands.upload },
    'separator',
    { id: 'list', label: t('View as list'), icon: 'list-unordered', run: () => commands.view('list') },
    { id: 'grid', label: t('View as icons'), icon: 'layout-grid-line', run: () => commands.view('grid') },
    'separator',
    { id: 'sort-name', label: t('Sort by name'), icon: 'sort-alphabet-asc', run: () => commands.sort('name') },
    { id: 'sort-kind', label: t('Sort by kind'), icon: 'shapes-line', run: () => commands.sort('kind') },
    { id: 'sort-size', label: t('Sort by size'), icon: 'sort-number-desc', run: () => commands.sort('size') },
    { id: 'sort-modified', label: t('Sort by date modified'), icon: 'time-line', run: () => commands.sort('modified') },
  ];
}

/** Menu entries for the selected rows; no rows means the empty-space menu. */
export function menuEntries(rows: readonly Row[], commands: FilesCommands, t: Translate): MenuEntry[] {
  const [first] = rows;
  if (!first) return backgroundEntries(commands, t);
  if (rows.length === 1) return first.type === 'folder' ? folderEntries(first.folder, first.id, commands, t) : itemEntries(first.entry, commands, t);
  const ids = rows.map((row) => row.id);
  const blocked = rows.some((row) => row.type === 'item' && !row.entry.can.delete);
  return [
    { id: 'move', label: t('Move {count} items to…', { count: rows.length }), icon: 'folder-transfer-line', run: () => commands.moveDialog(ids) },
    ...trash(ids, commands, t, blocked),
  ];
}
