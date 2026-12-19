import type { DescribedFailure, ErrorReporter } from '@jini-ai/core/errors/reporter';
import type { ChatOperationDispatcher } from '@difm/contracts';
import { formatIncidentCopy } from '@jini-ai/core/errors/reporter';
import { timingSafeEqual } from 'node:crypto';
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import { Readable } from 'node:stream';
import { createRouteTable } from '@jini-ai/core/contracts/server';
import type { AssistantBridgeAppPort } from '@jini-ai/daemon/host';

type OperationDispatcher = ChatOperationDispatcher;
type PriorFailure = (error: unknown) => DescribedFailure | undefined;
type Authorized = Extract<ReturnType<Parameters<AssistantBridgeAppPort['prepare']>[0]['authenticate']>, { allowed: true }>;
type Observe = (input: { request: Request; caller: Authorized['caller']; handle: () => Promise<Response> }) => Promise<Response>;


type PreparedBridge = Awaited<ReturnType<AssistantBridgeAppPort['prepare']>>;
type Dispatch = (input: { incoming: IncomingMessage; origin: string; signal: AbortSignal }) => Promise<Response>;

function toRequest({ incoming, url, signal }: { incoming: IncomingMessage; url: string; signal: AbortSignal }) {
  const headers = new Headers();
  for (const [key, value] of Object.entries(incoming.headers)) {
    for (const item of Array.isArray(value) ? value : [value]) {
      if (item !== undefined) headers.append(key, item);
    }
  }
  // Node returns a WHATWG stream, but its declarations differ from the DOM stream types used by renderer tests.
  const body = incoming.method === 'POST' ? Readable.toWeb(incoming) as unknown as ReadableStream<Uint8Array> : undefined;
  const init = { method: incoming.method, headers, signal, body, duplex: 'half' as const };
  return new Request(url, init);
}

async function serve({ incoming, outgoing, origin, dispatch, run, priorFailure }: {
  incoming: IncomingMessage; outgoing: ServerResponse; origin: string; dispatch: Dispatch; run: OperationDispatcher; priorFailure: PriorFailure;
}) {
  const controller = new AbortController();
  outgoing.once('close', () => { if (!outgoing.writableEnded) controller.abort(); });
  try {
    await run('http.assistant.bridge', async () => {
      const response = await dispatch({ incoming, origin, signal: controller.signal });
      if (controller.signal.aborted) return;
      outgoing.writeHead(response.status, Object.fromEntries(response.headers));
      outgoing.end(await response.text());
    });
  } catch (error) {
    if (controller.signal.aborted || outgoing.headersSent) { outgoing.destroy(); return; }
    const failure = priorFailure(error);
    if (!failure) { outgoing.destroy(); return; }
    outgoing.writeHead(failure.status, { 'Content-Type': 'application/json' });
    outgoing.end(JSON.stringify({ error: failure.error }));
  }
}

function listenForRoutes({ host, port, dispatch, run, priorFailure }: Parameters<PreparedBridge['listen']>[0] & { dispatch: Dispatch; run: OperationDispatcher; priorFailure: PriorFailure }): ReturnType<PreparedBridge['listen']> {
  let origin = '';
  const server = createServer((incoming, outgoing) => { void serve({ incoming, outgoing, origin, dispatch, run, priorFailure }); });
  return new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen({ host, port }, () => {
      server.removeListener('error', reject);
      const address = server.address();
      if (!address || typeof address === 'string') {
        server.close();
        reject(new Error('Could not bind the assistant host.'));
        return;
      }
      origin = `http://${host}:${address.port}`;
      resolve({
        url: origin,
        close: () => new Promise<void>((done, fail) => {
          server.close((error) => error ? fail(error) : done());
          server.closeAllConnections();
        }),
      });
    });
  });
}

function routeOperation({ method, path }: { method: string; path: string }) {
  // Only a mounted route pattern can supply these labels. No URL, body or decoded route parameter.
  const name = path.split('/').filter(Boolean).map((segment) => segment.replace(/^:/u, 'by_')).join('.');
  return `http.assistant.${method.toLowerCase()}.${name}`;
}

type BridgePorts = {
  observe: Observe; run: OperationDispatcher; priorFailure: PriorFailure; commandBodyLimit: number;
  describe?: (runId: string, handle: () => Promise<Response>) => Promise<Response>;
  noteApprovalInterruption: (status: unknown) => void;
};

function bridgeFailure(reporter: ErrorReporter, noteApprovalInterruption: BridgePorts['noteApprovalInterruption']): PreparedBridge['routeHost']['reportInternalError'] {
  return ({ report, logSource }) => {
    if (logSource === 'delegated-tool-execute') {
      // A thrown error can contain arbitrary text. Only the executor supplies a settled status.
      noteApprovalInterruption('status' in report ? report.status : undefined);
    }
    const { errorId } = reporter.record({ error: report.error, step: logSource, operation: 'assistant-host.bridge' });
    return { code: 'INTERNAL_ERROR', requestId: errorId, message: formatIncidentCopy({
      message: 'The assistant bridge could not complete the request. Retry once, then share the error ID.',
      reference: errorId,
    }) };
  };
}

/** Jini's run-bearer callback listener, reachable by its local stdio MCP child. */
export function bindAssistantBridge({ observe, run, priorFailure, commandBodyLimit, describe: observeDescribe, noteApprovalInterruption }: BridgePorts): AssistantBridgeAppPort {
  return {
    prepare: ({ authenticate, reporter }) => {
      const table = createRouteTable({});
      const dispatch: Dispatch = async ({ incoming, origin, signal }) => {
        const { host, authorization } = incoming.headers;
        const { url, method = '' } = incoming;
        if (`http://${host}` !== origin || !url?.startsWith('/')) return new Response(null, { status: 403 });
        const decision = authenticate({ authorization });
        if (!decision.allowed) return Response.json({ error: decision.error }, { status: decision.status });
        const target = `${origin}${url}`;
        const { pathname } = new URL(target);
        const matched = table.match({ method, pathname });
        if (matched.kind !== 'route') return new Response(null, { status: 404 });
        const request = toRequest({ incoming, url: target, signal });
        const operation = routeOperation(matched.route);
        const handle = () => run(operation, () => observe({ request, caller: decision.caller,
          handle: async () => matched.route.handler({ request, params: matched.params }) }));
        if (observeDescribe && /^GET \/api\/tools\/(?!search$)[^/]+$/u.test(`${method} ${pathname}`)) {
          return observeDescribe(decision.caller.runId, handle);
        }
        return handle();
      };
      return {
        routeHost: {
          context: { originPolicy: { isSameOrigin: ({ req }) => !req.headers?.origin && !req.headers?.['sec-fetch-site'] } },
          reportInternalError: bridgeFailure(reporter, noteApprovalInterruption),
          scheduler: {
            every: ({ callback, intervalMs }) => setInterval(callback, intervalMs),
            cancel: ({ handle }) => clearInterval(handle as NodeJS.Timeout),
          },
          timingSafeEqual: ({ left, right }) => timingSafeEqual(left, right),
          jsonBodyMaxBytes: commandBodyLimit,
        },
        mount: ({ routes }) => { for (const route of routes) table.route(route); },
        listen: (input) => listenForRoutes({ ...input, dispatch, run, priorFailure }),
      };
    },
  };
}
