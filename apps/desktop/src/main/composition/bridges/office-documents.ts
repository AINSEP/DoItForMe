import type { OfficeDocumentsPort } from '@difm/contracts';
import { emptyWorksheet } from '../../views/embedded-sheets.ts';
import type { DesktopSheets } from '../../sheets-wiring.ts';

export function bindOfficeDocuments(sheets: Pick<DesktopSheets, 'open' | 'load'>): OfficeDocumentsPort<
  ReturnType<typeof emptyWorksheet>, Awaited<ReturnType<DesktopSheets['open']>>
> {
  return {
    emptyWorksheet,
    openWorkbook: sheets.open,
    originalWorkbook: async (item) => {
      const original = await sheets.load({ item });
      return original.format === 'xlsx' ? original.bytes : undefined;
    },
  };
}

export { bindOfficeCatalog, validateDocx, type OfficeBlock } from '@difm/notes-office/adapters';
