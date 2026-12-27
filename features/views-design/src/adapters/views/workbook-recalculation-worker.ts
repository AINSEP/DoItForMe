import { parentPort, workerData } from 'node:worker_threads';
import type { WorkbookContent } from '@difm/contracts';
import { recalculateWorkbook } from './embedded-sheets.ts';

if (!parentPort) throw new Error('Workbook recalculation requires a worker.');
parentPort.postMessage(await recalculateWorkbook(workerData as WorkbookContent));
