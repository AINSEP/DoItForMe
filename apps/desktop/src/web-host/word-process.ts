import { fork } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import type { WordProcess } from '../main/notes/adapters/word.ts';

export function createWordProcess({ worker = fileURLToPath(new URL('./word-worker.cjs', import.meta.url)) }: { worker?: string }, { start = fork } = {}): WordProcess {
  return { fork: (_file, args, options) => {
    const child = start(worker, args ?? [], { env: {}, stdio: ['ignore', 'ignore', 'ignore', 'ipc'],
      serialization: 'advanced', execArgv: options?.execArgv ?? [] });
    child.once('error', () => child.emit('exit', 1, null));
    return Object.assign(child, { postMessage: (bytes: Uint8Array) => {
      if (child.connected) child.send(bytes, () => {});
    } }) as unknown as ReturnType<WordProcess['fork']>;
  } };
}
