import type { ChatFailureReporter } from '@difm/contracts';
import { createServer, type IncomingMessage } from 'node:http';
import type { WebhookRequest, WebhookResponse } from '../core/messaging/ports.js';

const bodyLimit = 32 * 1024;

async function readBody(request: IncomingMessage) {
  const chunks: Buffer[] = [];
  let bytes = 0;
  for await (const chunk of request.iterator({ destroyOnReturn: false })) {
    const buffer = Buffer.from(chunk);
    bytes += buffer.length;
    if (bytes > bodyLimit) return;
    chunks.push(buffer);
  }
  return Buffer.concat(chunks).toString('base64');
}

type ListenerPorts = {
  id: string; config: { port: number; signatureHeader: string }; active: () => boolean; signal: AbortSignal;
  report?: ChatFailureReporter;
  receive: (input: { request: WebhookRequest; signal: AbortSignal }) => Promise<WebhookResponse>;
};

function requestUrl(target: string | undefined) {
  return new URL('http://127.0.0.1' + (target?.startsWith('/') ? target : '/'));
}

function openWebhookServer({ id, config, active, receive, signal, report }: ListenerPorts) {
  let pending: Promise<void> | undefined;
  let requests = 0;
  let resetAt = 0;
  const path = '/messaging/' + id;
  const server = createServer({ requestTimeout: 10_000, headersTimeout: 5_000, connectionsCheckingInterval: 1_000 }, (incoming, outgoing) => {
    const reply = ({ status, body }: { status: number; body?: string }) => {
      outgoing.writeHead(status, { 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'no-store', connection: 'close' });
      outgoing.end(body);
    };
    const url = requestUrl(incoming.url);
    if (url.pathname !== path || !active() || signal.aborted) return reply({ status: 404 });
    if (incoming.method !== 'GET' && incoming.method !== 'POST') return reply({ status: 405 });
    if (pending) return reply({ status: 503 });
    const at = Date.now();
    if (at >= resetAt) {
      resetAt = at + 60_000;
      requests = 0;
    }
    if (++requests > 120) return reply({ status: 429 });
    const handle = async () => {
      const disconnected = new AbortController();
      outgoing.once('close', () => disconnected.abort());
      const requestSignal = AbortSignal.any([signal, disconnected.signal, AbortSignal.timeout(20_000)]);
      if (incoming.method === 'GET') {
        if (url.search.length > 1024) return reply({ status: 400 });
        return reply(await receive({ request: { method: 'GET', query: url.search }, signal: requestSignal }));
      }
      const signature = incoming.headers[config.signatureHeader];
      if (typeof signature !== 'string' || signature.length > 256) return reply({ status: 403 });
      const body = await readBody(incoming);
      if (body === undefined) return reply({ status: 413 });
      return reply(await receive({ request: { method: 'POST', body, signature }, signal: requestSignal }));
    };
    pending = handle().catch((error: unknown) => {
      if (!signal.aborted && !outgoing.destroyed) report?.({ operation: 'messaging.webhook.receive', error });
      if (!outgoing.destroyed && !outgoing.headersSent) reply({ status: 503 });
    })
      .finally(() => { pending = undefined; });
  });
  return { server, pending: () => pending };
}

export function bindWebhookListener(ports: ListenerPorts) {
  const { config, active, signal } = ports;
  const { server, pending } = openWebhookServer(ports);
  let problem: string | null = null;
  let stopped: Promise<void> | undefined;
  const close = () => {
    if (stopped || !server.listening) return;
    stopped = new Promise<void>((resolve) => {
      server.close(() => { stopped = undefined; resolve(); });
      server.closeAllConnections();
    });
  };
  let opening = false;
  server.on('error', (error) => {
    ports.report?.({ operation: 'messaging.webhook.listen', error });
    opening = false;
    problem = `Could not open the webhook listener on port ${config.port}.`;
  });
  server.on('listening', () => {
    opening = false;
    problem = null;
    server.unref();
    if (signal.aborted || !active()) close();
  });
  const sync = () => {
    if (signal.aborted || !active()) { close(); return; }
    if (server.listening || opening || stopped) return;
    opening = true;
    server.listen(config.port, '127.0.0.1');
  };
  const timer = setInterval(sync, 2_000);
  timer.unref();
  sync();
  return {
    problem: () => problem,
    stop: () => { clearInterval(timer); close(); },
    drain: async () => {
      if (opening) await new Promise<void>((resolve) => {
        const settle = () => {
          server.off('listening', settle);
          server.off('error', settle);
          resolve();
        };
        server.once('listening', settle);
        server.once('error', settle);
      });
      await Promise.all([stopped, pending()]);
    },
  };
}
