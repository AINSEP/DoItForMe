import type { FileFolder } from '@difm/contracts/files';

export function uniqueFolderName(siblings: readonly Pick<FileFolder, 'name'>[], name: string) {
  const taken = new Set(siblings.map((folder) => folder.name.toLowerCase()));
  if (!taken.has(name.toLowerCase())) return name;
  for (let index = 2; ; index++) if (!taken.has(`${name} ${index}`.toLowerCase())) return `${name} ${index}`;
}

export function folderPath(folders: readonly FileFolder[], id: string | null) {
  const byId = new Map(folders.map((folder) => [folder.id, folder]));
  const names: string[] = [];
  for (let current = id ? byId.get(id) : undefined; current && names.length < 64; current = current.parentId ? byId.get(current.parentId) : undefined) {
    names.unshift(current.name);
  }
  return names.join('/');
}
