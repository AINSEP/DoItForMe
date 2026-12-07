import { fileURLToPath } from 'node:url';
import type { WordProcess } from '@difm/notes-office';
import { bindWordReader } from '@difm/notes-office/adapters';

export function bindHostWordReader(process: WordProcess) {
  // Electron spawns its utilityProcess entry here. The browser adapter substitutes its Node IPC worker.
  const worker = fileURLToPath(new URL('../../notes/adapters/word-worker.cjs', import.meta.url));
  return bindWordReader({ process, worker });
}
