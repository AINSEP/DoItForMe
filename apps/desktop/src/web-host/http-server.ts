import { mcpUiSandboxDocument, mcpUiSandboxPolicy } from '../main/mcp-ui-sandbox.ts';
import { redactError } from '../contracts/redaction.ts';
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
import type { createLocalAccess } from './local-access.ts';
import type { createRpcHandler } from './rpc-http.ts';
import type { createWebRenderer } from './vite-renderer.ts';

type Request = { req: IncomingMessage; res: ServerResponse };
type Ports = {
  access: ReturnType<typeof createLocalAccess>;
  ready: Promise<boolean>;
  clients: ReturnType<typeof createBrowserClients>;
  ipc: ReturnType<typeof createIpcAdapter>;
  rpc: ReturnType<typeof createRpcHandler>['serve'];
  widgetFrame?: (token: string) => Promise<{ html: string; policy: string } | undefined>;
  chat?: () => CompositionServices['chat'] | undefined;
  renderer: ReturnType<typeof createWebRenderer> extends Promise<infer T> ? T : never;
};

function reject({ res, code }: { res: ServerResponse; code: number }) {
  res.statusCode = code;
  res.end();
}

const ipcChatDelivery = new Set<string>(electronChatDelivery);

function handleRpc({ req, res, ...ports }: Request & Omit<Ports, 'renderer'>) {
  if (!ports.access.rpc({ req })) return reject({ res, code: 403 });
  const client = ports.clients.get({ id: req.headers[webBridge.tabHeader] });
  if (!client) return reject({ res, code: 409 });
  const channel = req.url?.slice(webBridge.rpc.length + 1) ?? '';
  if (ipcChatDelivery.has(channel) || !ports.ipc.has({ channel })) return reject({ res, code: 404 });
  return ports.rpc({ req, res, channel, client });
}

async function serveWidget({ req, res, widgetFrame }: Request & Pick<Ports, 'widgetFrame'>, token: string) {
  if (req.method !== 'GET' || req.headers['sec-fetch-dest'] !== 'iframe' || req.headers['sec-fetch-site'] !== 'same-origin') {
    return reject({ res, code: 403 });
  }
  const frame = await widgetFrame?.(token).catch(() => undefined);
  if (!frame) return reject({ res, code: 404 });
  res.setHeader('X-Frame-Options', 'SAMEORIGIN');
  res.setHeader('Content-Security-Policy', `${frame.policy}; frame-ancestors 'self'`);
  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  res.end(frame.html);
}

function handleChat({ req, res, access, chat }: Request & Pick<Ports, 'access' | 'chat'>) {
  const owner = access.chatOwner({ req });
  if (!owner) return reject({ res, code: 403 });
  const service = chat?.();
  if (!service) return reject({ res, code: 503 });
  return serveChat({ req, res, chat: service, owner });
}

function isChatRoute(url: string | undefined) { return url === agUiPath || url === agUiPath + '/stop'; }

function serveMcpUiSandbox(res: ServerResponse, origin: string) {
  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  res.setHeader('Content-Security-Policy', `${mcpUiSandboxPolicy}; frame-ancestors ${origin}`);
  res.setHeader('Referrer-Policy', 'no-referrer');
  res.end(mcpUiSandboxDocument(origin));
}

async function serve({ req, res, ...ports }: Request & Ports) {
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  if (ports.access.sandbox({ req })) return serveMcpUiSandbox(res, ports.access.sandboxOrigin);
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Cross-Origin-Resource-Policy', 'same-origin');
  res.setHeader('Referrer-Policy', 'no-referrer');
  if (!ports.access.local({ req })) return reject({ res, code: 403 });
  // The port is reserved while the workspace opens and registers its handlers.
  const ready = await ports.ready;
  if (res.destroyed) return;
  if (!ready) return reject({ res, code: 503 });
  if (req.url === webBridge.connection) return reject({ res, code: ports.access.rpc({ req }) ? 204 : 403 });
  if (isChatRoute(req.url)) return handleChat({ req, res, ...ports });
  if (req.url?.startsWith(webBridge.rpc + '/')) return handleRpc({ req, res, ...ports });
  return serveRenderer({ req, res, access: ports.access, renderer: ports.renderer, widgetFrame: ports.widgetFrame });
}

function serveRenderer({ req, res, access, renderer, widgetFrame }: Request & Pick<Ports, 'access' | 'renderer' | 'widgetFrame'>) {
  const route = req.url?.split('?')[0];
  if (route?.startsWith(widgetFramePath)) return serveWidget({ req, res, widgetFrame }, route.slice(widgetFramePath.length));
  if (route === '/' || route === '/index.html') {
    if (!access.document({ req })) return reject({ res, code: 403 });
    return renderer.document({ req, res });
  }
  if (req.method !== 'GET' || req.headers['sec-fetch-site'] !== 'same-origin') return reject({ res, code: 403 });
  return renderer.assets(req, res);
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
  clients.wss.handleUpgrade(req, socket, head, (webSocket) => clients.wss.emit('connection', webSocket, req));
}

export function createHttpServer(ports: Ports, { makeServer = createServer, logger = console }: {
  makeServer?: typeof createServer; logger?: Pick<Console, 'error'>;
} = {}) {
  const server = makeServer({ requestTimeout: 180_000 }, (req, res) => {
    void Promise.resolve().then(() => serve({ req, res, ...ports })).catch((error: unknown) => {
      logger.error('[difm] Could not serve the browser renderer', redactError(error));
      if (res.headersSent) res.destroy();
      else reject({ res, code: 500 });
    });
  });
  server.on('upgrade', (req, socket, head) => upgrade({ req, socket, head, ...ports }));
  return server;
}
