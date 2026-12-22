import { randomBytes, timingSafeEqual } from 'node:crypto';
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { z } from 'zod';
import { computerMcpTools, isComputerTool, type ComputerTool } from '../../core/computer-use/tools.ts';

const requestSchema = z.strictObject({ tool: z.string().max(64), arguments: z.unknown() });

async function readInvocation(request: IncomingMessage) {
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of request as AsyncIterable<Buffer>) {
    size += chunk.length;
    if (size > 16_384) throw new Error('The MCP request is too large.');
    chunks.push(chunk);
  }
  return requestSchema.parse(JSON.parse(Buffer.concat(chunks).toString('utf8')));
}

function reply(response: ServerResponse, status: number, value: unknown) {
  if (response.destroyed) return;
  response.writeHead(status, { 'content-type': 'application/json', 'cache-control': 'no-store' });
  response.end(JSON.stringify(value));
}

export const computerMcpPrefix = 'computer-mcp-';

export async function openComputerMcp({ userData, script, run }: {
  userData: string; script: string; run: (name: ComputerTool, input: unknown, signal: AbortSignal) => Promise<unknown>;
}) {
  const token = randomBytes(32).toString('hex');
  const expected = Buffer.from('Bearer ' + token);
  const directory = await mkdtemp(path.join(userData, computerMcpPrefix));
  const connection = path.join(directory, 'connection.json');
  const server = createServer({ requestTimeout: 16_000, headersTimeout: 5000 }, (request, response) => {
    if (request.headers.origin || !request.headers.authorization) return reply(response, 404, {});
    const header = Buffer.from(request.headers.authorization);
    if (header.length !== expected.length || !timingSafeEqual(header, expected)) return reply(response, 404, {});
    if (request.method === 'GET' && request.url === '/tools') return reply(response, 200, computerMcpTools());
    if (request.method !== 'POST' || request.url !== '/call' || request.headers['content-type'] !== 'application/json') {
      return reply(response, 404, {});
    }
    const abort = new AbortController();
    response.once('close', () => abort.abort());
    void readInvocation(request).then(async ({ tool, arguments: args }) => {
      const operation = tool.startsWith('computer_') ? tool.slice('computer_'.length) : '';
      if (!isComputerTool(operation)) throw new Error('Unknown computer tool.');
      return run(operation, args ?? {}, abort.signal);
    }).then((value) => reply(response, 200, value), (error: unknown) => {
      const message = error instanceof z.ZodError ? 'Invalid computer tool arguments.' :
        error instanceof Error ? error.message : 'The computer tool failed.';
      reply(response, 400, { error: message });
    });
  });
  const close = async () => {
    server.close();
    server.closeAllConnections();
    await rm(directory, { recursive: true, force: true });
  };
  try {
    const port = await new Promise<number>((resolve, reject) => {
      server.once('error', reject);
      server.listen(0, '127.0.0.1', () => {
        const address = server.address();
        if (address && typeof address !== 'string') resolve(address.port);
        else reject(new Error('Could not start the local computer-use MCP connection.'));
      });
    });
    await writeFile(connection, JSON.stringify({ port, token }), { mode: 0o600, flag: 'wx' });
    const config = JSON.stringify({ mcpServers: { 'computer-use': { command: 'node', args: [script, '--connection', connection] } } }, null, 2);
    return { config, close };
  } catch (error) {
    await close();
    throw error;
  }
}
