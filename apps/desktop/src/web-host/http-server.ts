import { trackNodeRequest } from '@jini-ai/http-kit/observability';
import { observabilityPath } from '../contracts/observability.ts';
import { bindObservabilityHttp } from './observability-http.ts';
import { RequestRefusal } from '../main/composition/diagnostics/catalog.ts';
import { mcpUiSandboxDocument, mcpUiSandboxPolicy } from '../main/mcp-ui-sandbox.ts';
import { encode } from '@msgpack/msgpack';
import type { Diagnostics } from '../main/composition/diagnostics/index.ts';
import { priorFailure } from '../main/composition/diagnostics/dispatcher.ts';
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import type { Duplex } from 'node:stream';
import { widgetFramePath } from '../contracts/plugin-ui.ts';
import { electronChatDelivery } from '../main/composition/transport/chat.ts';
import { agUiPath } from '../contracts/chat-ag-ui.ts';
import type { CompositionServices } from '../main/composition/index.ts';
import { serveChat } from './chat-http.ts';
import { webBridge } from '../contracts/web-transport.ts';
import type { createBrowserClients } from './browser-clients.ts';
import type { createIpcAdapter } from './ipc-adapter.ts';
import type { LocalAccessPort } from './local-access.ts';
import type { createRpcHandler } from './rpc-http.ts';
import { rendererHmrPath, type WebRenderer } from './renderer.ts';

type Request = { req: IncomingMessage; res: ServerResponse };
type Ports = {
  diagnostics: Diagnostics;
  access: LocalAccessPort;
  ready: Promise<boolean>;
  clients: ReturnType<typeof createBrowserClients>;
  ipc: ReturnType<typeof createIpcAdapter>;
  rpc: ReturnType<typeof createRpcHandler>['serve'];
  widgetFrame?: (token: string) => Promise<{ html: string; policy: string } | undefined>;
  chat?: () => CompositionServices['chat'] | undefined;
  renderer: WebRenderer;
};

const ipcChatDelivery = new Set<string>(electronChatDelivery);

function handleRpc({ req, res, ...ports }: Request & Omit<Ports, 'renderer'>) {
  if (!ports.access.rpc({ req })) throw new RequestRefusal('UNTRUSTED');
  const client = ports.clients.get({ id: req.headers[webBridge.tabHeader] });
  if (!client) throw new RequestRefusal('NO_TAB');
  const channel = req.url?.slice(webBridge.rpc.length + 1) ?? '';
  if (ipcChatDelivery.has(channel) || !ports.ipc.has({ channel })) throw new RequestRefusal('NO_ROUTE');
  return ports.rpc({ req, res, channel, client });
}

async function serveWidget({ req, res, widgetFrame }: Request & Pick<Ports, 'widgetFrame'>, token: string) {
  if (req.method !== 'GET' || req.headers['sec-fetch-dest'] !== 'iframe' || req.headers['sec-fetch-site'] !== 'same-origin') {
    throw new RequestRefusal('UNTRUSTED');
  }
  const frame = await widgetFrame?.(token);
  if (!frame) throw new RequestRefusal('NO_ROUTE');
  res.setHeader('X-Frame-Options', 'SAMEORIGIN');
  res.setHeader('Content-Security-Policy', `${frame.policy}; frame-ancestors 'self'`);
  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  res.end(frame.html);
}

function handleChat({ req, res, access, chat }: Request & Pick<Ports, 'access' | 'chat'>) {
  const owner = access.chatOwner({ req });
  if (!owner) throw new RequestRefusal('UNTRUSTED');
  const service = chat?.();
  if (!service) throw new RequestRefusal('STARTING');
  return serveChat({ req, res, chat: service, owner });
}

function isChatRoute(url: string | undefined) { return url === agUiPath || url === agUiPath + '/stop'; }

function serveMcpUiSandbox(res: ServerResponse, origin: string) {
  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  res.setHeader('Content-Security-Policy', `${mcpUiSandboxPolicy}; frame-ancestors ${origin}`);
  res.setHeader('Referrer-Policy', 'no-referrer');
  res.end(mcpUiSandboxDocument(origin));
}

async function serve({ req, res, ...ports }: Request & Ports & { observability: ReturnType<typeof bindObservabilityHttp> }) {
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  if (ports.access.sandbox({ req })) return serveMcpUiSandbox(res, ports.access.sandboxOrigin);
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Cross-Origin-Resource-Policy', 'same-origin');
  res.setHeader('Referrer-Policy', 'no-referrer');
  if (!ports.access.local({ req })) throw new RequestRefusal('UNTRUSTED');
  // The port is reserved while the workspace opens and registers its handlers.
  const ready = await ports.ready;
  if (res.destroyed) return;
  if (!ready) throw new RequestRefusal('STARTING');
  if (req.url === webBridge.connection) return confirmConnection({ req, res, access: ports.access });
  if (isObservabilityRoute(req.url)) return ports.observability({ req, res });
  if (isChatRoute(req.url)) return handleChat({ req, res, ...ports });
  if (req.url?.startsWith(webBridge.rpc + '/')) return handleRpc({ req, res, ...ports });
  return serveRenderer({ req, res, access: ports.access, renderer: ports.renderer, widgetFrame: ports.widgetFrame });
}

function confirmConnection({ req, res, access }: Request & Pick<Ports, 'access'>) {
  if (!access.rpc({ req })) throw new RequestRefusal('UNTRUSTED');
  res.statusCode = 204;
  res.end();
}

async function serveRenderer({ req, res, access, renderer, widgetFrame }: Request & Pick<Ports, 'access' | 'renderer' | 'widgetFrame'>) {
  const route = reqPath(req.url);
  if (isDocument(req)) {
    if (!access.document({ req, res })) throw new RequestRefusal('UNTRUSTED');
    if (res.writableEnded) return;
    return renderer.document({ req, res });
  }
  if (!access.authenticated({ req })) throw new RequestRefusal('UNTRUSTED');
  if (route?.startsWith(widgetFramePath)) return serveWidget({ req, res, widgetFrame }, route.slice(widgetFramePath.length));
  if (req.method !== 'GET' || req.headers['sec-fetch-site'] !== 'same-origin') throw new RequestRefusal('UNTRUSTED');
  await renderer.assets(req, res);
  // The built renderer has already answered. Keep the URL out of the incident.
  if (res.statusCode === 404) throw new Error('Workspace asset missing (404). Reload the workspace.');
}

function upgrade({ req, socket, head, access, clients }: Pick<Ports, 'access' | 'clients'> & {
  req: IncomingMessage; socket: Duplex; head: Buffer;
}) {
  if (!access.upgrade({ req }) || clients.full()) {
    // A reloading tab can reset a rejected upgrade while the response is being written.
    socket.once('error', () => socket.destroy());
    socket.end('HTTP/1.1 403 Forbidden\r\nConnection: close\r\n\r\n');
    return;
  }
  clients.wss.handleUpgrade(req, socket, head, (webSocket) => {
    if (!access.lockedUpgrade({ req })) clients.trackAnonymous(webSocket);
    clients.wss.emit('connection', webSocket, req);
  });
}

function reqPath(url: string | undefined) { return url?.split('?')[0]; }
/**
 * Every page of the app is the same document, so a reload or a typed address asks for its own path.
 * The browser says when it is loading a page; a widget frame loads with another destination.
 */
function isDocument(req: IncomingMessage) {
  const route = reqPath(req.url);
  return route === '/' || route === '/index.html' || req.headers['sec-fetch-dest'] === 'document';
}

function isDocumentNavigation(req: IncomingMessage) {
  return req.method === 'GET' && req.headers['sec-fetch-mode'] === 'navigate' && req.headers['sec-fetch-dest'] === 'document';
}

function isObservabilityRoute(url: string | undefined) {
  const path = reqPath(url);
  return path === observabilityPath || path?.startsWith(observabilityPath + '/');
}

// No link back into the app: following one would be a same-origin load, which is what was just refused.
// Self-contained because a refused load may not fetch the app's styles.
const refusedPage = `<!doctype html>
<html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>Do It For Me</title>
<style>
  :root { color-scheme: light dark; font-family: system-ui, sans-serif; line-height: 1.5; }
  body { display: grid; place-items: center; min-height: 100vh; margin: 0; padding: 1.5rem; box-sizing: border-box; }
  main { max-width: 26rem; padding: 2rem; border: 1px solid color-mix(in srgb, currentColor 18%, transparent); border-radius: 0.75rem; }
  h1 { margin: 0 0 0.75rem; font-size: 1.25rem; line-height: 1.3; }
  p { margin: 0.5rem 0 0; }
</style>
<main>
  <h1>Do It For Me could not open this page</h1>
  <p>It was opened by a link or another program, so it was not loaded.</p>
  <p>Type the address into the address bar yourself, or open Do It For Me with its app launcher.</p>
</main>
</html>
`;

function requestOperation(req: IncomingMessage) {
  const { url } = req;
  if (isObservabilityRoute(url)) return 'http.observability';
  if (url === webBridge.connection) return 'http.bridge.connect';
  if (url?.startsWith(webBridge.rpc + '/')) return 'http.bridge.rpc';
  if (url === agUiPath) return 'http.chat.open';
  if (url === agUiPath + '/stop') return 'http.chat.stop';
  if (url?.startsWith(widgetFramePath)) return 'http.widget.frame';
  return isDocument(req) ? 'http.renderer.document' : 'http.renderer.asset';
}

function sendFailure({ req, res, error, operation }: Request & { error: unknown; operation: string }) {
  if (res.writableEnded) return;
  if (res.headersSent || res.destroyed) { res.destroy(); return; }
  const failure = priorFailure(error);
  if (!failure) { res.destroy(); return; }
  const { message, code, requestId } = failure.error;
  res.statusCode = failure.status;
  if (code === 'DIFM_UNTRUSTED' && operation === 'http.renderer.document' && isDocumentNavigation(req)) {
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.setHeader('Content-Security-Policy', "default-src 'none'; style-src 'unsafe-inline'; frame-ancestors 'none'");
    res.end(refusedPage);
    return;
  }
  const payload = { error: message, code, ...(requestId ? { errorId: requestId } : {}) };
  if (operation === 'http.bridge.rpc') {
    res.setHeader('Content-Type', webBridge.binaryType);
    res.end(encode(payload));
  } else {
    res.setHeader('Content-Type', 'application/json');
    res.end(JSON.stringify(payload));
  }
}

export function createHttpServer(ports: Ports, { makeServer = createServer } = {}) {
  const { dispatch, localObservability } = ports.diagnostics;
  const observability = bindObservabilityHttp(ports.diagnostics, ports.access);
  const server = makeServer({ requestTimeout: 180_000 }, (req, res) => {
    const operation = requestOperation(req);
    const work = () => dispatch(operation, () => serve({ req, res, ...ports, observability }))
      .catch((error: unknown) => sendFailure({ req, res, error, operation }));
    const tracked = localObservability && !isObservabilityRoute(req.url) && trackNodeRequest({
      incoming: req, out: res, observability: localObservability.recorder.observability,
    }, { fallbackRoute: () => '/' + operation });
    void (tracked ? tracked.run(work) : work());
  });
  server.on('upgrade', (req, socket, head) => {
    const protocol = req.headers['sec-websocket-protocol'];
    if (ports.renderer.hmr && reqPath(req.url) === rendererHmrPath &&
      (protocol === 'vite-hmr' || protocol === 'vite-ping') && ports.access.local({ req }) && ports.access.authenticated({ req }) &&
      typeof req.headers.origin === 'string') {
      ports.renderer.hmr(req, socket, head);
      return;
    }
    void dispatch('http.bridge.upgrade', () => upgrade({ req, socket, head, ...ports })).catch((error: unknown) => {
      if (!priorFailure(error)) throw error;
      socket.destroy();
    });
  });
  return server;
}
