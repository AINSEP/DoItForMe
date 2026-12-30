import { fileURLToPath } from 'node:url';
import { noFileExcerpt, type FileExcerpt, type FileExcerptRequest, type ReadFileExcerpt } from '@difm/library-media/adapters';
import type { WordProcess } from '@difm/notes-office';
import type { ChatFailureReporter } from '@difm/contracts';

type Reply = FileExcerpt | { error: string };
class LibraryReaderError extends Error {}

function readInChild(process: WordProcess, input: FileExcerptRequest, signal?: AbortSignal) {
  return new Promise<FileExcerpt>((resolve, reject) => {
    signal?.throwIfAborted();
    const file = fileURLToPath(new URL('./library-reader-child.cjs', import.meta.url));
    const child = process.fork<FileExcerptRequest, Reply>(file, [], {
      env: {}, stdio: 'ignore', execArgv: ['--max-old-space-size=96'], serviceName: 'Do It For Me Library reader',
    });
    const abort = () => finish(new LibraryReaderError('Document extraction was cancelled.'), true);
    const timer = setTimeout(() => finish(new LibraryReaderError('Document extraction took too long. Try a smaller copy.'), true), 12_000);
    let done = false;
    function finish(result: FileExcerpt | Error, kill: boolean) {
      if (done) return;
      done = true;
      clearTimeout(timer);
      signal?.removeEventListener('abort', abort);
      if (kill) child.kill();
      if (result instanceof Error) reject(result);
      else resolve(result);
    }
    signal?.addEventListener('abort', abort, { once: true });
    child.once('spawn', () => { if (!done) child.postMessage(input); });
    child.once('message', (reply) => finish('error' in reply ? new LibraryReaderError(reply.error) : reply, true));
    child.once('exit', () => finish(new LibraryReaderError('Could not read this document within the available resources.'), false));
  });
}

export function bindHostFileReader(process: WordProcess, report: ChatFailureReporter): ReadFileExcerpt {
  const waiting: (() => void)[] = [];
  let active = 0;
  return async (input, signal) => {
    if (active === 2) await new Promise<void>((resume) => waiting.push(resume));
    else active++;
    try {
      return await readInChild(process, input, signal);
    } catch (error) {
      signal?.throwIfAborted();
      report({ operation: 'library.read-excerpt', error });
      return noFileExcerpt(error instanceof LibraryReaderError ? error.message : 'Could not read this document.');
    } finally {
      const next = waiting.shift();
      if (next) next();
      else active--;
    }
  };
}
