import { mcpUiSandboxPath } from '../contracts/mcp-ui-sandbox.ts';
import { randomBytes, timingSafeEqual } from 'node:crypto';
import type { IncomingMessage } from 'node:http';
import { webBridge } from '../contracts/web-transport.ts';

type Request = { req: IncomingMessage };

export function createLocalAccess({ origin, token = randomBytes(32).toString('hex'), externalToken }: { origin: URL; token?: string; externalToken?: string | undefined }) {
  const protocol = webBridge.socketProtocol + token;
  const local = ({ req }: Request) => {
    if (req.socket.localAddress !== '127.0.0.1' || req.socket.remoteAddress !== '127.0.0.1') return false;
    if (req.headers.host !== origin.host) return false;
    if (Object.keys(req.headers).some((key) => key === 'forwarded' || key.startsWith('x-forwarded-'))) return false;
    return req.headers.origin === undefined || req.headers.origin === origin.origin;
  };
  const matches = ({ actual, expected }: { actual: string | string[] | undefined; expected: string }) =>
    typeof actual === 'string' && Buffer.byteLength(actual) === expected.length
    && timingSafeEqual(Buffer.from(actual), Buffer.from(expected));
  const sameOrigin = (req: IncomingMessage) => req.headers.origin === origin.origin;
  return {
    token, protocol, local,
    sandboxOrigin: origin.origin,
    sandbox: ({ req }: Request) => req.url === mcpUiSandboxPath && req.method === 'GET'
      && req.socket.localAddress === '127.0.0.1' && req.socket.remoteAddress === '127.0.0.1'
      && req.headers.host === `127.0.0.1:${origin.port}` && req.headers['sec-fetch-dest'] === 'iframe',
    document: ({ req }: Request) => req.method === 'GET' && req.headers['sec-fetch-mode'] === 'navigate'
      && req.headers['sec-fetch-dest'] === 'document' && ['none', 'same-origin'].includes(req.headers['sec-fetch-site'] ?? ''),
    rpc: ({ req }: Request) => req.method === 'POST' && sameOrigin(req)
      && matches({ actual: req.headers[webBridge.authHeader], expected: token }),
    chatOwner: ({ req }: Request) => {
      if (req.method !== 'POST') return;
      if (sameOrigin(req) && matches({ actual: req.headers[webBridge.authHeader], expected: token })) return 'app';
      if (externalToken && req.headers.origin === undefined &&
        matches({ actual: req.headers.authorization, expected: 'Bearer ' + externalToken })) return 'external';
    },
    upgrade: ({ req }: Request) => local({ req }) && sameOrigin(req) && req.url === webBridge.events
      && matches({ actual: req.headers['sec-websocket-protocol'], expected: protocol }),
  };
}
