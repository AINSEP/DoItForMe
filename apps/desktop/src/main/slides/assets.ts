import { createImageRaster } from '../composition/bridges/library-io.ts';
import { sheetFormat } from '@difm/sheets';
import { CommandRefusal } from '@difm/commands';
import type { FileGrantScope } from '@difm/contracts';
import { OfficeError, pointsFrom, type ChartSource, type SlideAssets, type SlideReferenceKind } from '@jini-ai/office/slides';
import type { CommandCaller } from '@jini-ai/office/slides/tools';
import { workspaceFileGrants } from '../workspace-files.ts';
import type { DesktopLibrary } from '../composition/bridges/library-resources.ts';
import { libraryItem } from '../composition/bridges/library-files.ts';
import { visibleItem } from '@difm/library-media/tools';

export function bindSlideAssets({ library, files, sheets }: DesktopLibrary): SlideAssets & Required<Pick<SlideAssets, 'authorize'>> {
  const raster = createImageRaster({ format: 'png' });
  const thumbnail = createImageRaster({ width: 1600, height: 900, quality: 89 });
  return {
    chart: async (source: ChartSource) => {
      const { worksheets } = await sheets.open({ id: source.reference.slice(4) });
      const sheet = source.worksheet ? worksheets.find(({ name }) => name === source.worksheet) : worksheets[0];
      if (!sheet) throw new Error('The worksheet is unavailable.');
      // A chart reads at most 24 rows, header included, so its labels stay readable.
      try {
        return pointsFrom(sheet, source, { maxRows: source.headers ? 23 : 24 });
      } catch (error) {
        if (error instanceof OfficeError && error.code === 'invalid-range') {
          const row = /^The value on row (\d+), column \d+ must be a number\. Found /u.exec(error.message)?.[1];
          // Existing decks can render for callers who cannot read their source worksheet.
          if (row) throw new OfficeError('invalid-range', `The value on row ${row} must be a number.`);
        }
        throw error;
      }
    },
    image: async (reference: string, variant?: 'thumbnail') => {
      const item = libraryItem({ library, id: reference.slice(4) });
      if (item.kind !== 'image') throw new Error('Choose an image from the Library.');
      const read = variant === 'thumbnail' ? thumbnail : raster;
      const image = await read({ filePath: files.blobPath(item), mime: item.mime });
      if (!image) throw new Error('This Library image cannot be displayed.');
      return new Uint8Array(image.data);
    },
    authorize: (reference: string, kind: SlideReferenceKind, caller: CommandCaller) => {
      const chatId = caller.chatScope?.libraryChatId;
      if (!chatId) throw new CommandRefusal('INPUT', 'Deck commands require an active chat.');
      const approved = workspaceFileGrants(caller.chatScope as FileGrantScope | undefined);
      const item = visibleItem({ library, reference, chatId, ...(approved && { approved }) });
      if (kind === 'image' && item.kind === 'image') return;
      if (kind === 'chart' && sheetFormat(item)) return;
      throw new Error('Use an approved Library image or CSV/XLSX spreadsheet that matches the layout.');
    },
  };
}
