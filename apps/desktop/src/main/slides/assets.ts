import { createImageRaster } from '../composition/bridges/library-io.ts';
import { sheetFormat } from '@difm/sheets';
import { pointsFrom, type SlideAssets } from '@difm/documents';
import type { ChartSource } from '../../contracts/slides.ts';
import type { DesktopLibrary } from '../composition/bridges/library-resources.ts';
import { libraryItem } from '../composition/bridges/library-files.ts';
import { visibleItem } from '@difm/library-media/tools';

export function bindSlideAssets({ library, files, sheets }: DesktopLibrary): SlideAssets {
  const raster = createImageRaster({ format: 'png' });
  const thumbnail = createImageRaster({ width: 1600, height: 900, quality: 89 });
  return {
    chart: async (source: ChartSource) => {
      const { worksheets } = await sheets.open({ id: source.reference.slice(4) });
      const sheet = source.worksheet ? worksheets.find(({ name }) => name === source.worksheet) : worksheets[0];
      if (!sheet) throw new Error('The worksheet is unavailable.');
      return pointsFrom(sheet, source);
    },
    image: async (reference: string, variant?: 'thumbnail') => {
      const item = libraryItem({ library, id: reference.slice(4) });
      if (item.kind !== 'image') throw new Error('Choose an image from the Library.');
      const read = variant === 'thumbnail' ? thumbnail : raster;
      const image = await read({ filePath: files.blobPath(item), mime: item.mime });
      if (!image) throw new Error('This Library image cannot be displayed.');
      return new Uint8Array(image.data);
    },
    authorize: (chatId: string, reference: string, kind: 'image' | 'chart', approved?: readonly string[]) => {
      const item = visibleItem({ library, reference, chatId, approved });
      if (kind === 'image' && item.kind === 'image') return;
      if (kind === 'chart' && sheetFormat(item)) return;
      throw new Error('Use an approved Library image or CSV/XLSX spreadsheet that matches the layout.');
    },
  };
}

export type { SlideAssets };
