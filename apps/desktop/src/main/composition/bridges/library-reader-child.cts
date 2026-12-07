import type { FileExcerptRequest } from '@difm/library-media/adapters';

async function read(input: FileExcerptRequest) {
  const { extractFileExcerpt } = await import('@difm/library-media/adapters');
  return extractFileExcerpt(input);
}

function answer(input: FileExcerptRequest, send: (result: object) => void) {
  void read(input).then(send, () => send({ error: 'The document reader could not finish.' }));
}

if (process.parentPort) {
  process.parentPort.once('message', ({ data }: { data: FileExcerptRequest }) =>
    answer(data, (result) => process.parentPort.postMessage(result)));
} else {
  process.once('message', (input: FileExcerptRequest) => answer(input, (result) => process.send?.(result)));
}
