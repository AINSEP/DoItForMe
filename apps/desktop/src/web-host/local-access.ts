import { randomBytes, timingSafeEqual } from 'node:crypto';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { mcpUiSandboxPath } from '../contracts/mcp-ui-sandbox.ts';
import { webBridge } from '../contracts/web-transport.ts';
import type { LocalAccessMode } from '../main/local-access.ts';

type Request = { req: IncomingMessage };
export interface LocalAccessPort {
  local(request: Request): boolean;
  sandbox(request: Request): boolean;
  sandboxOrigin: string;
  document(request: Request & { res: ServerResponse }): boolean;
  authenticated(request: Request): boolean;
  rpc(request: Request): boolean;
  observability(request: Request): boolean;
  chatOwner(request: Request): 'app' | 'external' | undefined;
  upgrade(request: Request): boolean;
  lockedUpgrade(request: Request): boolean;
}

function matches(actual: string | string[] | undefined, expected: string) {
  return typeof actual === 'string' && Buffer.byteLength(actual) === Buffer.byteLength(expected)
    && timingSafeEqual(Buffer.from(actual), Buffer.from(expected));
}

function loopback(req: IncomingMessage, host: string) {
  return req.socket.localAddress === '127.0.0.1' && req.socket.remoteAddress === '127.0.0.1'
    && req.headersDistinct.host?.length === 1 && req.headers.host === host;
}

const secret = () => randomBytes(32).toString('hex');

function browserBoundary(origin: URL) {
  return ({ req }: Request) => {
    const site = req.headers['sec-fetch-site'];
    return loopback(req, origin.host) && (req.headers.origin === undefined || req.headers.origin === origin.origin)
      && (site === undefined || site === 'same-origin' || site === 'none');
  };
}

export function createLocalAccess({ origin, token = secret(), externalToken = secret(), initialMode = 'open' }: {
  origin: URL; initialMode?: LocalAccessMode; token?: string; externalToken?: string;
}) {
  let mode = initialMode;
  let launchPath: string | undefined = '/?launch=' + secret();
  const cookie = 'difm-' + origin.port + '=' + secret();
  const setCookie = (res: ServerResponse) => res.setHeader('Set-Cookie', cookie + '; Path=/; HttpOnly; SameSite=Strict');
  const local = browserBoundary(origin);
  const shell = (req: IncomingMessage) => req.headers.cookie?.split(/;\s*/u).some((entry) => matches(entry, cookie))
    || matches(req.headers[webBridge.authHeader], token);
  const bearer = (req: IncomingMessage) => req.headers.origin === undefined && matches(req.headers.authorization, 'Bearer ' + externalToken);
  const credentials = (req: IncomingMessage) => shell(req) || bearer(req);
  const authenticated = ({ req }: Request) => mode === 'open' || credentials(req);
  const lockedUpgrade = ({ req }: Request) => credentials(req)
    || matches(req.headers['sec-websocket-protocol'], webBridge.socketProtocol + token);
  const access: LocalAccessPort = {
    local, authenticated, observability: ({ req }) => Boolean(shell(req)) && local({ req }),
    sandboxOrigin: origin.origin,
    // This inert iframe lives on a separate origin by design and has no bridge.
    sandbox: ({ req }) => req.url === mcpUiSandboxPath && req.method === 'GET'
      && loopback(req, '127.0.0.1:' + origin.port) && req.headers['sec-fetch-dest'] === 'iframe',
    document: ({ req, res }) => {
      if (req.method !== 'GET' || req.headers['sec-fetch-mode'] !== 'navigate'
        || req.headers['sec-fetch-dest'] !== 'document' || !['none', 'same-origin'].includes(req.headers['sec-fetch-site'] ?? '')) return false;
      if (launchPath && req.url === launchPath) {
        launchPath = undefined;
        setCookie(res);
        res.writeHead(303, { Location: '/' }).end();
        return true;
      }
      if (mode === 'locked') return Boolean(shell(req));
      // An agent can lock mid-stream without an HTTP response to the shell.
      setCookie(res);
      return true;
    },
    rpc: ({ req }) => req.method === 'POST' && authenticated({ req }),
    chatOwner: ({ req }) => {
      if (req.method !== 'POST' || !authenticated({ req })) return;
      return req.headers.origin === undefined ? 'external' : 'app';
    },
    lockedUpgrade,
    upgrade: ({ req }) => local({ req }) && req.url === webBridge.events
      && (mode === 'open' || lockedUpgrade({ req })),
  };
  return {
    access, setCookie, mcpToken: externalToken,
    launchUrl: () => mode === 'locked' && launchPath ? new URL(launchPath, origin).href : origin.href,
    update: (next: LocalAccessMode) => { mode = next; },
  };
}
