import { createNodeListener } from '@jini-ai/http-kit/node-listener';
import type { IncomingMessage, ServerResponse } from 'node:http';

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
  return Buffer.concat(chunks);
}

export type WebhookRequest = {
  url: URL; method?: string; header: (name: string) => string | undefined;
  readBody: () => Promise<Uint8Array | undefined>; signal: AbortSignal;
};
export type WebhookResponse = { status: number; body?: string };
type Ports = {
  port: number; active: () => boolean; signal: AbortSignal;
  dispatch: (request: WebhookRequest) => Promise<WebhookResponse>;
  report: (operation: 'receive' | 'listen', error: unknown) => void;
  problemChanged?: () => void;
};

function bindProblem(changed?: () => void) {
  let problem: string | null = null;
  return {
    read: () => problem,
    set: (next: string | null) => {
      if (next === problem) return;
      problem = next;
      changed?.();
    },
  };
}

function requestUrl(target: string | undefined) {
  return new URL('http://127.0.0.1' + (target?.startsWith('/') ? target : '/'));
}

function response(out: ServerResponse, { status, body }: WebhookResponse) {
  if (out.destroyed || out.headersSent) return;
  out.writeHead(status, { 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'no-store', connection: 'close' });
  out.end(body);
}

function bindDispatcher(ports: Ports, work: Set<Promise<void>>) {
  return async ({ incoming, out }: { incoming: IncomingMessage; out: ServerResponse }, connection: { signal: AbortSignal }) => {
    const pending = dispatchRequest(ports, incoming, out, connection.signal);
    work.add(pending);
    try { await pending; } finally { work.delete(pending); }
  };
}

async function dispatchRequest(ports: Ports, incoming: IncomingMessage, out: ServerResponse, disconnected: AbortSignal) {
  const signal = AbortSignal.any([ports.signal, disconnected, AbortSignal.timeout(20_000)]);
  try {
    if (ports.signal.aborted || !ports.active()) return response(out, { status: 404 });
    const reply = await ports.dispatch({ url: requestUrl(incoming.url), method: incoming.method,
      header: (name) => {
        const value = incoming.headers[name];
        return typeof value === 'string' ? value : undefined;
      },
      readBody: () => readBody(incoming), signal });
    response(out, reply);
  } catch (error) {
    if (!signal.aborted && !out.destroyed) ports.report('receive', error);
    response(out, { status: 503 });
  }
}

export function bindLoopbackWebhook(ports: Ports) {
  const work = new Set<Promise<void>>();
  const listener = createNodeListener({ host: '127.0.0.1', port: ports.port, dispatcher: { handle: bindDispatcher(ports, work) },
    limits: { requestTimeout: 10_000, headersTimeout: 5_000, shutdownTimeoutMs: 0 } });
  const problem = bindProblem(ports.problemChanged);
  let transition: Promise<void> | undefined;
  let stopped = false;
  const failed = (message: string, error: unknown) => {
    if (problem.read() !== message) ports.report('listen', error);
    problem.set(message);
  };
  const sync = () => {
    if (transition) return;
    let enabled: boolean;
    try { enabled = !stopped && !ports.signal.aborted && ports.active(); }
    catch (error) { return failed('Could not check whether the webhook listener is needed.', error); }
    // Nothing to listen for, or already listening: an earlier failure no longer applies.
    if (enabled === Boolean(listener.origin())) return problem.set(null);
    transition = (enabled ? listener.start() : listener.stop())
      .then(() => problem.set(null))
      .catch((error: unknown) => {
        failed(`Could not open the webhook listener on port ${ports.port}.`, error);
      }).finally(() => { transition = undefined; });
  };
  const timer = setInterval(sync, 2_000);
  timer.unref();
  sync();
  return {
    sync,
    origin: listener.origin,
    problem: problem.read,
    stop: () => { stopped = true; clearInterval(timer); sync(); },
    drain: async () => {
      await transition;
      await listener.stop();
      await Promise.all(work);
    },
  };
}
