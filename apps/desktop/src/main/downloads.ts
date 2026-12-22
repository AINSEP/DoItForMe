import { CommandRefusal } from '@difm/commands';
import { randomUUID } from 'node:crypto';
import { mkdir } from 'node:fs/promises';
import path from 'node:path';
import type { DownloadItem } from 'electron';
import { passwordExportName } from '../contracts/downloads.ts';
import type { DownloadCategory, DownloadReceipts } from './download-receipts.ts';

type DownloadHost = { directory: string; reveal(file: string): void; openFolder(folder: string): Promise<string>; changed(): void };

export function bindDownloads(host: DownloadHost) {
  const paths = new Map<string, string>();
  let latest: { id: string; path: string } | undefined;
  let receipts: DownloadReceipts | undefined;
  const completed = (file: string, { source = 'export', receipt = true }: { source?: DownloadCategory; receipt?: boolean } = {}) => {
    latest = { id: randomUUID(), path: file };
    if (paths.size >= 30) paths.delete(paths.keys().next().value!);
    paths.set(latest.id, file);
    if (receipt) receipts?.record({ id: latest.id, file, source });
    host.changed();
    host.reveal(file);
    return latest;
  };
  // After a restart only the receipts know where an earlier download went.
  const downloadedPath = (id?: string) => id ? paths.get(id) ?? receipts?.find(id)?.path : latest?.path ?? receipts?.latest()?.path;
  return {
    latest: () => latest,
    defaultPath: (name: string) => path.join(host.directory, path.basename(name)),
    completed,
    bindReceipts: (store: DownloadReceipts) => { receipts = store; },
    receipts: () => {
      if (!receipts) throw new CommandRefusal('INPUT', 'Download history is available in the desktop app.');
      return receipts;
    },
    openFolder: async ({ id }: { id?: string }) => {
      const file = downloadedPath(id);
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

type TrackedItem = Pick<DownloadItem, 'setSaveDialogOptions' | 'getFilename' | 'getSavePath' | 'once'>;

export function trackDownload(item: TrackedItem, downloads: Pick<Downloads, 'completed' | 'defaultPath'>) {
  // Read the suggested name now; the person can rename the file in the save dialog.
  const name = item.getFilename();
  item.setSaveDialogOptions({ defaultPath: downloads.defaultPath(name) });
  item.once('done', (_event, state) => {
    // An exported password list holds secrets, so the assistant gets no receipt for it.
    if (state === 'completed' && item.getSavePath()) {
      downloads.completed(item.getSavePath(), { source: 'browser', receipt: name !== passwordExportName });
    }
  });
}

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
