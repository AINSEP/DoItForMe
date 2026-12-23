import type { SheetValue } from '../ports.js';

/** Keep a spreadsheet program from reading exported text as a formula. */
export function escapeFormulaText(rows: SheetValue[][]) {
  return rows.map((row) => row.map((value) =>
    typeof value === 'string' && /^(?:\s*[=+\-@＝＋－＠]|[\t\r\n])/u.test(value) ? `'${value}` : value));
}
