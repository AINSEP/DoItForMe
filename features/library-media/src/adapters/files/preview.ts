import { readFile } from 'node:fs/promises';
import type { Library, LibraryFileStore } from '../../core/index.js';
import type { createFilesService } from './service.js';

/** The waveform decoder holds the whole recording in memory. */
const waveformBytes = 32 * 1024 * 1024;

type Ports = {
  service: Pick<ReturnType<typeof createFilesService>, 'find'>; library: Pick<Library, 'get'>; files: Pick<LibraryFileStore, 'blobPath'>;
  raster: (input: { filePath: string; mime: string }) => Promise<{ data: Uint8Array } | undefined>;
};

export function bindFilePreview({ service, library, files, raster }: Ports) {
  return async (key: string): Promise<{ bytes?: Uint8Array }> => {
    const entry = service.find(key);
    const item = entry.libraryId ? library.get({ id: entry.libraryId }) : undefined;
    if (!item) return {};
    // The renderer cannot fetch the media address, so a small recording arrives here for its waveform.
    if (item.mime.startsWith('audio/') && item.size <= waveformBytes) return { bytes: new Uint8Array(await readFile(files.blobPath(item))) };
    if (item.kind !== 'image') return {};
    const result = await raster({ filePath: files.blobPath(item), mime: item.mime });
    return result ? { bytes: new Uint8Array(result.data) } : {};
  };
}
