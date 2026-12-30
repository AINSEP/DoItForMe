import type { FileFolder } from '@difm/contracts/files';
import { folderPath } from './files-model.js';

export const fold = (value: string) => value.normalize('NFC').toLocaleLowerCase().trim();
export const folderLabel = (folders: readonly FileFolder[], id: string) => folderPath(folders, id).map(({ name }) => name).join(' / ');

/** A deep path keeps its end, which is what tells folders apart; the start is cut. */
export function shortPath(label: string, keep = 2) {
  const parts = label.split(' / ');
  return parts.length > keep ? ['…', ...parts.slice(-keep)].join(' / ') : label;
}

/** Folders whose name or full path contains every typed word; the closest name matches first. */
export function matchFolders(folders: readonly FileFolder[], query: string) {
  const words = fold(query).split(/\s+/u).filter(Boolean);
  const rows = folders.map((folder) => ({ folder, path: folderLabel(folders, folder.id) }));
  if (!words.length) return rows.sort((a, b) => a.path.localeCompare(b.path));
  const score = ({ folder, path }: { folder: FileFolder; path: string }) => {
    const name = fold(folder.name);
    const whole = words.join(' ');
    return name === whole ? 0 : name.startsWith(whole) ? 1 : name.includes(whole) ? 2 : fold(path).includes(whole) ? 3 : 4;
  };
  return rows.filter(({ path }) => words.every((word) => fold(path).includes(word)))
    .sort((a, b) => score(a) - score(b) || a.path.localeCompare(b.path));
}

