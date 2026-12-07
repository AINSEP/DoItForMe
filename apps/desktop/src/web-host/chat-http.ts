import type { IncomingMessage, ServerResponse } from 'node:http';
import { EventEncoder } from '@ag-ui/encoder';
import { createAgUiSseWriter } from '@jini-ai/chat/server/ag-ui';
import { redactSecrets } from '@jini-ai/core';
import { agUiPath, isAgUiTerminal } from '../contracts/chat-ag-ui.ts';
import type { CompositionServices } from '../main/composition/index.ts';

const encoder = new EventEncoder();

type Request = { req: IncomingMessage; res: ServerResponse };

async function readJson({ req }: Pick<Request, 'req'>) {
  if (req.headers['content-type']?.split(';')[0] !== 'application/json') throw new Error('Send a JSON request.');
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of req.iterator({ destroyOnReturn: false }) as AsyncIterable<Buffer>) {
    size += chunk.length;
    if (size > 256 * 1024) {
      req.resume();
      throw new Error('The AG-UI request is too large.');
    }
    chunks.push(chunk);
  }
  return JSON.parse(Buffer.concat(chunks).toString('utf8')) as unknown;
}

function stream({ res, raw, chat, owner }: Pick<Request, 'res'> & { raw: unknown; chat: CompositionServices['chat']; owner: string }) {
  const wire = createAgUiSseWriter({
    encoder,
    write: ({ chunk }) => {
      res.write(chunk);
      if (res.writableLength > 1024 * 1024) res.destroy();
    },
  });
  res.setHeader('Content-Type', wire.contentType);
  res.on('error', () => { res.destroy(); });
  const detach = chat.open({ raw, owner, sink: (event) => {
    if (res.destroyed || res.writableEnded) return;
    wire.writeEvent({ event });
    if (isAgUiTerminal(event)) res.end();
  } });
  res.once('close', detach);
  if (res.destroyed) detach();
}

export async function serveChat({ req, res, chat, owner }: Request & { chat: CompositionServices['chat']; owner: string }) {
  try {
    const raw = await readJson({ req });
    if (res.destroyed) return;
    if (req.url !== agUiPath + '/stop') return stream({ res, raw, chat, owner });
    const { runId } = (raw ?? {}) as { runId?: unknown };
    if (typeof runId !== 'string' || !/^[\w-]{1,80}$/u.test(runId)) throw new Error('Invalid run ID.');
    await chat.stop({ runId, owner });
    res.statusCode = 204;
    res.end();
  } catch (error) {
    if (res.headersSent || res.destroyed) { res.destroy(); return; }
    res.statusCode = 400;
    res.setHeader('Content-Type', 'application/json');
    res.end(JSON.stringify({ error: redactSecrets({ input: error instanceof Error ? error.message : 'Invalid AG-UI request.' }) }));
  }
}
