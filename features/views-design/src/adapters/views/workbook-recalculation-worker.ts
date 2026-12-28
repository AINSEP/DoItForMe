import { parentPort, workerData } from 'node:worker_threads';
import type { WorkbookContent } from '@difm/contracts';
import { patchWorkbook } from './embedded-sheets.ts';

if (!parentPort) throw new Error('Workbook recalculation requires a worker.');
parentPort.postMessage(await patchWorkbook(workerData as WorkbookContent, { op: 'sheet.recalc' }));
