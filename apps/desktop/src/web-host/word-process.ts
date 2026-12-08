import { basename } from 'node:path';
import { fork } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import type { WordProcess } from '@difm/notes-office';

export function createWordProcess({ worker = fileURLToPath(new URL('./word-worker.cjs', import.meta.url)) }: { worker?: string }, { start = fork } = {}): WordProcess {
  const launch = (file: string, args: string[], options: Parameters<WordProcess['fork']>[2]) => {
    const entry = basename(file) === 'word-worker.cjs' ? worker : file;
    const child = start(entry, args ?? [], { env: {}, stdio: ['ignore', 'ignore', 'ignore', 'ipc'],
      serialization: 'advanced', execArgv: options?.execArgv ?? [] });
    child.once('error', () => child.emit('exit', 1, null));
    return Object.assign(child, { postMessage: (input: object) => {
      if (child.connected) child.send(input, () => {});
    } }) as unknown as ReturnType<WordProcess['fork']>;
  };
  return { fork: launch as WordProcess['fork'] };
}
