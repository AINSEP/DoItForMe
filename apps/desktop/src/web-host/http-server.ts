import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import type { Duplex } from 'node:stream';
import { widgetFramePath } from '../contracts/plugin-ui.ts';
import { webBridge } from '../contracts/web-transport.ts';
import type { createBrowserClients } from './browser-clients.ts';
import type { createIpcAdapter } from './ipc-adapter.ts';
import type { createLocalAccess } from './local-access.ts';
import type { createRpcHandler } from './rpc-http.ts';
import type { createWebRenderer } from './vite-renderer.ts';

type Request = { req: IncomingMessage; res: ServerResponse };
type Ports = {
  access: ReturnType<typeof createLocalAccess>;
  clients: ReturnType<typeof createBrowserClients>;
  ipc: ReturnType<typeof createIpcAdapter>;
  rpc: ReturnType<typeof createRpcHandler>['serve'];
  widgetFrame?: (token: string) => Promise<{ html: string; policy: string } | undefined>;
  renderer: ReturnType<typeof createWebRenderer> extends Promise<infer T> ? T : never;
};

function reject({ res, code }: { res: ServerResponse; code: number }) {
  res.statusCode = code;
  res.end();
}

function handleRpc({ req, res, ...ports }: Request & Omit<Ports, 'renderer'>) {
  if (!ports.access.rpc({ req })) return reject({ res, code: 403 });
  const client = ports.clients.get({ id: req.headers[webBridge.tabHeader] });
  if (!client) return reject({ res, code: 409 });
  const channel = req.url?.slice(webBridge.rpc.length + 1) ?? '';
  if (!ports.ipc.has({ channel })) return reject({ res, code: 404 });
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

function serve({ req, res, ...ports }: Request & Ports) {
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Cross-Origin-Resource-Policy', 'same-origin');
  res.setHeader('Referrer-Policy', 'no-referrer');
  if (!ports.access.local({ req })) return reject({ res, code: 403 });
  if (req.url?.startsWith(webBridge.rpc + '/')) return handleRpc({ req, res, ...ports });
  return serveDocument({ req, res, ...ports });
}

function serveDocument({ req, res, ...ports }: Request & Ports) {
  const route = req.url?.split('?')[0];
  if (route?.startsWith(widgetFramePath)) return serveWidget({ req, res, widgetFrame: ports.widgetFrame }, route.slice(widgetFramePath.length));
  if (route === '/' || route === '/index.html') {
    if (!ports.access.document({ req })) return reject({ res, code: 403 });
    return ports.renderer.document({ req, res });
  }
  if (req.method !== 'GET' || req.headers['sec-fetch-site'] !== 'same-origin') return reject({ res, code: 403 });
  return ports.renderer.assets(req, res);
}

function upgrade({ req, socket, head, access, clients }: Pick<Ports, 'access' | 'clients'> & {
  req: IncomingMessage; socket: Duplex; head: Buffer;
}) {
  if (!access.upgrade({ req }) || clients.full()) {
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
      logger.error('[difm] Could not serve the browser renderer', error);
      if (res.headersSent) res.destroy();
      else reject({ res, code: 500 });
    });
  });
  server.on('upgrade', (req, socket, head) => upgrade({ req, socket, head, ...ports }));
  return server;
}
