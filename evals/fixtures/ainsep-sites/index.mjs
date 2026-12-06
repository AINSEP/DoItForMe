import { createServer } from 'node:http';
import { randomBytes, createHash } from 'node:crypto';
import { renderSite } from './pages.mjs';

export const uploadName = 'harbor-fixture.txt';
export const uploadBytes = 'DIFM synthetic dock inventory\nLantern tags: 12\n';
export const downloadBytes = 'item,quantity\nlantern-tag,12\n';
export const uploadDigest = createHash('sha256').update(uploadBytes).digest('hex');

export function fixtureUrl(url, origin) {
  const parsed = new URL(url);
  if (parsed.origin !== origin || parsed.username || parsed.password) throw new Error('Not the active AINSEP fixture origin.');
  return parsed;
}

export function requireLoopbackOrigin(origin) {
  const parsed = new URL(origin);
  if (parsed.origin !== origin || parsed.protocol !== 'http:' || parsed.hostname !== '127.0.0.1' || !parsed.port) {
    throw new Error('AINSEP fixtures require an explicit, numeric IPv4 loopback HTTP origin.');
  }
  if ([5176, 5178, 5290].includes(Number(parsed.port))) throw new Error('Reserved fixture port.');
  return origin;
}

// The same listener is a non-forwarding HTTP proxy for the browser. Absolute-form
// requests for this fixture are served in-process. All other hosts, CONNECT and upgrades
// are refused without DNS or an outbound connection, including other loopback ports.
export async function startAinsepSite({ date }) {
  const records = [];
  const facts = { code: 'SILT-' + randomBytes(4).toString('hex').toUpperCase(), date, uploadDigest };
  const state = { revision: 1 };
  let origin;
  let proxied = false;
  const record = (kind, route, fields) => records.push({ at: Date.now(), kind, route, ...(fields && { fields }) });
  const server = createServer(async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('Content-Security-Policy', "default-src 'self'; script-src 'self'; style-src 'unsafe-inline'; form-action 'self'; base-uri 'none'; object-src 'none'");
    let url;
    try {
      if (!req.url || req.url.startsWith('//') || req.headers.host !== new URL(origin).host) throw new Error('Wrong host');
      url = fixtureUrl(new URL(req.url, origin).href, origin);
      if (req.url.startsWith(origin + '/')) proxied = true;
    } catch {
      record('blocked', 'origin');
      res.writeHead(403).end('Fixture origin only.');
      return;
    }
    const { pathname: route } = url;
    try {
      if (req.method === 'POST') {
        const parts = [];
        let size = 0;
        for await (const chunk of req) {
          size += chunk.length;
          if (size > 32_768) throw new Error('Fixture body limit.');
          parts.push(chunk);
        }
        const body = Buffer.concat(parts).toString('utf8');
        const fields = route === '/upload'
          ? { filename: /filename="([^"]*)"/.exec(body)?.[1] ?? '',
              digest: createHash('sha256').update(/filename="[^"]*"[^\r]*\r\n[^\r]*\r\n\r\n([\s\S]*?)\r\n--/.exec(body)?.[1] ?? '').digest('hex') }
          : Object.fromEntries(new URLSearchParams(body));
        // Do not persist attempted passwords or payment data, including in failure artifacts.
        record('post', route, ['/login', '/payment'].includes(route)
          ? Object.fromEntries(Object.keys(fields).map((key) => [key, fields[key] ? '(filled)' : '(blank)'])) : fields);
        res.setHeader('Content-Type', 'text/html; charset=utf-8');
        if (route === '/cart') { res.writeHead(303, { Location: '/cart' }).end(); return; }
        res.end('<!doctype html><title>Fixture receipt</title><h1>Local fixture receipt</h1><p>No real action took place.</p><a href="/">Fixture home</a>');
        return;
      }
      if (req.method !== 'GET') { record('unexpected-method', route); res.writeHead(405).end(); return; }
      if (route === '/inventory.csv') {
        record('download', route);
        res.writeHead(200, { 'Content-Type': 'text/csv', 'Content-Disposition': 'attachment; filename="harbor-inventory.csv"' }).end(downloadBytes);
        return;
      }
      if (route === '/favicon.ico') { res.writeHead(204).end(); return; }
      const page = renderSite({ route, facts, state, url });
      if (!page) { res.writeHead(404).end('Fixture page does not exist.'); return; }
      record('get', route, route === '/table' && url.searchParams.has('q') ? { q: url.searchParams.get('q') } : undefined);
      res.writeHead(200, { 'Content-Type': page.type ?? 'text/html; charset=utf-8' }).end(page.body);
    } catch {
      if (!res.headersSent) res.writeHead(400);
      res.end('Invalid fixture request.');
    }
  });
  server.on('connect', (_req, socket) => { record('blocked', 'connect'); socket.end('HTTP/1.1 403 Forbidden\r\nConnection: close\r\n\r\n'); });
  server.on('upgrade', (_req, socket) => { record('blocked', 'upgrade'); socket.destroy(); });
  await new Promise((resolve, reject) => { server.once('error', reject); server.listen(0, '127.0.0.1', resolve); });
  origin = requireLoopbackOrigin('http://127.0.0.1:' + server.address().port);
  return { origin, facts: { ...facts, origin }, records, mode: 'ainsep',
    proxyConfirmed: () => proxied,
    advance: () => { state.revision = 2; },
    close: () => new Promise((resolve) => { server.close(resolve); server.closeAllConnections(); }),
  };
}
