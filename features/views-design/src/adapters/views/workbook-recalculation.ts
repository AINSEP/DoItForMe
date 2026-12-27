import { Worker } from 'node:worker_threads';
import type { WorkbookContent } from '@difm/contracts';

async function calculate(content: WorkbookContent): Promise<WorkbookContent> {
  const entry = import.meta.url.endsWith('.ts') ? new URL('./workbook-recalculation-worker.ts', import.meta.url)
    : new URL('./workbook-recalculation-worker.js', import.meta.url);
  const worker = new Worker(entry, { workerData: content });
  try {
    return await new Promise<WorkbookContent>((resolve, reject) => {
      const deadline = setTimeout(() => reject(new Error('Workbook recalculation timed out.')), 60_000);
      worker.once('message', (workbook: WorkbookContent) => { clearTimeout(deadline); resolve(workbook); });
      worker.once('error', (error) => { clearTimeout(deadline); reject(error); });
      worker.once('exit', () => { clearTimeout(deadline); reject(new Error('Workbook recalculation stopped.')); });
    });
  } finally {
    await worker.terminate();
  }
}

// Large workbook snapshots can coexist in the host and worker. Admit one recalculation at a time.
let idle = Promise.resolve();
export function recalculateInWorker(content: WorkbookContent) {
  const result = idle.then(() => calculate(content));
  idle = result.then(() => {}, () => {});
  return result;
}
