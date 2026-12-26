import { randomBytes, timingSafeEqual } from 'node:crypto';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { decideLocalAccess, type LocalAccessSecretStore } from '@jini-ai/http-kit/local-access';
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

const pageUrls: ReadonlySet<string> = new Set(['/', '/index.html']);

type Gate = { origin: URL; secrets: LocalAccessSecretStore; cookieName: string; outsidePageLoads: boolean; mode: () => LocalAccessMode };

/**
 * Jini's local access guard decides Host, Origin, browser fetch metadata and which outside page loads get in.
 * It always runs as 'open' because each route here has its own credential rule, applied by the caller.
 */
function browserGate({ origin, secrets, cookieName, outsidePageLoads, mode }: Gate) {
  return ({ req }: Request) => {
    // Jini lets a credential stand in for a local peer. This host never does.
    if (req.socket.localAddress !== '127.0.0.1' || req.socket.remoteAddress !== '127.0.0.1') return false;
    return decideLocalAccess({
      method: req.method ?? '', rawHeaders: req.rawHeaders, path: req.url?.split('?')[0] ?? '', peerAddress: req.socket.remoteAddress,
      // Every route that reads a body checks its own content type, and not all of them take JSON.
      route: 'upload',
    }, {
      origin: origin.origin, mode: 'open', secret: secrets, shellCookieName: cookieName,
      // Jini would open every page route. Only the app page itself, with no query, needs this.
      allowUnauthenticatedPages: outsidePageLoads && mode() === 'open' && pageUrls.has(req.url ?? ''),
    }).ok;
  };
}

/** This launch's shell cookie, in the shape Jini's guard reads. The bearer token is the one external tools get. */
function shellSecrets(cookieName: string, externalToken: string) {
  const shellToken = secret();
  const cookie = cookieName + '=' + shellToken;
  const secrets = { token: () => externalToken, shellToken: () => shellToken, cookie: () => cookie + '; Path=/; HttpOnly; SameSite=Strict' };
  return { cookie, secrets };
}

type Options = { origin: URL; initialMode?: LocalAccessMode; token?: string; externalToken?: string; outsidePageLoads?: boolean };

export function createLocalAccess({ origin, token = secret(), externalToken = secret(), initialMode = 'open', outsidePageLoads = false }: Options) {
  let mode = initialMode;
  let launchPath: string | undefined = '/?launch=' + secret();
  const cookieName = 'difm-' + origin.port;
  const { cookie, secrets } = shellSecrets(cookieName, externalToken);
  const setCookie = (res: ServerResponse) => res.setHeader('Set-Cookie', secrets.cookie());
  const local = browserGate({ origin, secrets, cookieName, outsidePageLoads, mode: () => mode });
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
      // The gate has already judged the site the load came from. A page load must also say where it came from.
      if (req.method !== 'GET' || req.headers['sec-fetch-mode'] !== 'navigate'
        || req.headers['sec-fetch-dest'] !== 'document' || req.headers['sec-fetch-site'] === undefined) return false;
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
