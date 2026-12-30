export type SheetFormat = 'csv' | 'xlsx';
export type SheetValue = string | number | boolean | null;

export interface SheetCell {
  row: number;
  column: number;
  value: SheetValue;
  formula?: string;
}

export interface Worksheet {
  name: string;
  rows: number;
  columns: number;
  cells: SheetCell[];
}

export type SheetDocument = { format: SheetFormat; worksheets: Worksheet[]; grid?: string };

export interface SheetEdit extends SheetCell {
  sheet: string;
}

export interface SheetCodec {
  open(input: { format: SheetFormat; bytes: Uint8Array }): Promise<Worksheet[]>;
  openWithGrid?(input: { format: SheetFormat; bytes: Uint8Array }): Promise<Omit<SheetDocument, 'format'>>;
  /** The editable grid for a file whose formatting it can carry. */
  grid(input: { format: SheetFormat; bytes: Uint8Array; worksheets: Worksheet[] }): Promise<string | undefined>;
  save(input: { format: SheetFormat; bytes: Uint8Array; edits: SheetEdit[] }): Promise<Uint8Array>;
  result(input: { result: SheetResult }): Uint8Array;
}

export type ColumnType = 'VARCHAR' | 'DOUBLE' | 'BOOLEAN';
export interface SheetTable {
  columns: Array<{ name: string; type: ColumnType }>;
  rows: SheetValue[][];
}

export interface SheetResult {
  columns: string[];
  rows: SheetValue[][];
  truncated: boolean;
}

export interface SheetAnalysis {
  query(input: { table: SheetTable; sql: string; limit: number; signal: AbortSignal }): Promise<SheetResult>;
}
