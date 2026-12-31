/** Jini names these when it registers them, so the parity gate cannot read them from this source.
 * Kept free of imports: the gate loads this file without loading the editor engines. */
export const jiniSheetCommandIds = ['sheet.read_range', 'sheet.set_range', 'sheet.add_rows', 'sheet.add_sheet', 'sheet.add_chart', 'sheet.format',
  'sheet.manage_sheet', 'sheet.delete_rows', 'sheet.delete_columns', 'sheet.delete_sheet', 'sheet.recalc', 'sheet.undo'];
