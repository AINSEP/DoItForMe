import type { LibraryItem } from '@difm/library';
import { createImageRaster } from '@difm/library/node';
import { openPdfRaster } from '@difm/pdf/node';
import { canScan } from '../../contracts/ocr.ts';
import type { LibraryFileStore } from '../library/files.ts';

const readPhoto = createImageRaster({ width: 2400, height: 2400, quality: 92 });
const maxSourceBytes = 64 * 1024 * 1024;

export type ScanRaster = { bytes: Uint8Array; width: number; height: number };

export async function openScan({ item, files }: { item: LibraryItem; files: LibraryFileStore }) {
  if (!canScan(item)) throw new Error('Choose a PDF or a supported photo.');
  if (item.size > maxSourceBytes) throw new Error('Choose a scan or photo up to 64 MiB.');
  if (item.mime === 'application/pdf') {
    const bytes = await files.read({ ...item, limit: item.size });
    if (bytes.length !== item.size) throw new Error('The PDF file is incomplete.');
    return openPdfRaster({ bytes });
  }
  return {
    pageCount: 1,
    raster: async (): Promise<ScanRaster> => {
      const photo = await readPhoto({ filePath: files.blobPath(item), mime: item.mime });
      if (!photo) throw new Error('Could not decode this photo. Try opening it as a JPEG or PNG.');
      return { bytes: photo.data, width: photo.info.width, height: photo.info.height };
    },
    close: async () => {},
  };
}
