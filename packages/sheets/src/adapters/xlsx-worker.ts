import { parentPort, workerData } from 'node:worker_threads';
import { exportXlsx, readXlsx, readXlsxGrid, readXlsxWithGrid, saveXlsx, writeSheetRows } from './xlsx.js';
import { packWorksheets, unpackWorksheets, type PackedWorksheet } from './workbook.js';

const operations = {
  open: async (input: Parameters<typeof readXlsx>[0]) => packWorksheets(await readXlsx(input)),
  openWithGrid: async (input: Parameters<typeof readXlsxWithGrid>[0]) => {
    const { worksheets, grid } = await readXlsxWithGrid(input);
    return { worksheets: packWorksheets(worksheets), grid };
  },
  grid: ({ bytes, worksheets }: { bytes: Uint8Array; worksheets: PackedWorksheet[] }) =>
    readXlsxGrid({ bytes, worksheets: unpackWorksheets(worksheets) }),
  save: saveXlsx,
  write: writeSheetRows,
  export: ({ sheets, original, grid }: { sheets: PackedWorksheet[]; original?: Uint8Array; grid?: string }) =>
    exportXlsx(unpackWorksheets(sheets), original, grid),
};

type Operation = keyof typeof operations;
export type XlsxResult<Key extends Operation> = Awaited<ReturnType<typeof operations[Key]>>;
export type XlsxRequest = { [Key in Operation]: { operation: Key; input: Parameters<typeof operations[Key]>[0] } }[Operation];
export type XlsxReply = { ok: true; operation: Operation; result: XlsxResult<Operation> } | { ok: false; error: string };

async function execute(request: XlsxRequest) {
  switch (request.operation) {
    case 'open': return operations.open(request.input);
    case 'openWithGrid': return operations.openWithGrid(request.input);
    case 'grid': return operations.grid(request.input);
    case 'save': return operations.save(request.input);
    case 'write': return operations.write(request.input);
    case 'export': return operations.export(request.input);
  }
}

if (!parentPort) throw new Error('The XLSX entry requires a worker thread.');
const request = workerData as XlsxRequest;
try {
  parentPort.postMessage({ ok: true, operation: request.operation, result: await execute(request) } satisfies XlsxReply);
} catch (error) {
  parentPort.postMessage({ ok: false, error: error instanceof Error ? error.message : String(error) } satisfies XlsxReply);
}
