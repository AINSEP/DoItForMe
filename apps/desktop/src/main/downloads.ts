import { CommandRefusal } from '@difm/commands';
import { randomUUID } from 'node:crypto';
import { mkdir } from 'node:fs/promises';
import path from 'node:path';

type DownloadHost = { directory: string; reveal(file: string): void; openFolder(folder: string): Promise<string>; changed(): void };

export function bindDownloads(host: DownloadHost) {
  const paths = new Map<string, string>();
  let latest: { id: string; path: string } | undefined;
  const completed = (file: string) => {
    latest = { id: randomUUID(), path: file };
    if (paths.size >= 30) paths.delete(paths.keys().next().value!);
    paths.set(latest.id, file);
    host.changed();
    host.reveal(file);
    return latest;
  };
  return {
    latest: () => latest,
    defaultPath: (name: string) => path.join(host.directory, path.basename(name)),
    completed,
    openFolder: async ({ id }: { id?: string }) => {
      const file = id ? paths.get(id) : latest?.path;
      if (!file) throw new CommandRefusal('INPUT', 'There is no recent completed download to reveal.');
      const problem = await host.openFolder(path.dirname(file));
      if (problem) throw new CommandRefusal('INPUT', 'The download folder could not be opened. Check whether it was moved.');
      return true;
    },
    save: async ({ name, write }: { name: string; write(file: string): Promise<void> }) => {
      await mkdir(host.directory, { recursive: true }).catch((error: unknown) => { throw downloadFailure(error); });
      const { name: stem, ext } = path.parse(path.basename(name));
      for (let count = 0; count < 1000; count++) {
        const file = path.join(host.directory, stem + (count ? ` (${count})` : '') + ext);
        try { await write(file); }
        catch (error) {
          if ((error as NodeJS.ErrnoException | null)?.code === 'EEXIST') continue;
          throw downloadFailure(error);
        }
        return completed(file);
      }
      throw new CommandRefusal('INPUT', 'Choose a different filename. Too many copies already exist in Downloads.');
    },
  };
}

export type Downloads = ReturnType<typeof bindDownloads>;

export function downloadFailure(error: unknown) {
  switch ((error as NodeJS.ErrnoException | null)?.code) {
    case 'EEXIST': return new CommandRefusal('INPUT', 'Choose a new filename. That file already exists.');
    case 'ENOENT': return new CommandRefusal('INPUT', 'The source file or destination folder is unavailable. Refresh the file list and choose an available folder.');
    case 'ENOSPC': return new CommandRefusal('INPUT', 'Free up disk space or choose a different download folder.');
    case 'EPERM':
    case 'EACCES': return new CommandRefusal('INPUT', 'Allow access to the selected folder or choose a writable folder.');
    default: return error;
  }
}
