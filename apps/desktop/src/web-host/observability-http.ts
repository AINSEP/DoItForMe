import type { IncomingMessage, ServerResponse } from 'node:http';
import { Readable } from 'node:stream';
import type { Diagnostics } from '../main/composition/diagnostics/index.ts';
import { RequestRefusal } from '../main/composition/diagnostics/catalog.ts';
import { createObservabilityRoutes } from '../main/composition/diagnostics/observability-routes.ts';
import type { LocalAccessPort } from './local-access.ts';

export function bindObservabilityHttp(diagnostics: Diagnostics, access: LocalAccessPort) {
  const origin = access.sandboxOrigin;
  const serve = createObservabilityRoutes(diagnostics, origin);
  return async ({ req, res }: { req: IncomingMessage; res: ServerResponse }) => {
    if (!access.observability({ req })) throw new RequestRefusal('UNTRUSTED');
    const method = req.method;
    if (method !== 'GET' && method !== 'POST') { res.writeHead(405).end(); return; }
    const sameOrigin = req.headers.origin === origin;
    if (method === 'POST' && !sameOrigin) throw new RequestRefusal('UNTRUSTED');
    const headers = { origin: sameOrigin ? origin : '', 'content-type': req.headers['content-type'] ?? '' };
    const request = new Request(origin + req.url, {
      method, headers, ...(method === 'POST' ? { body: Readable.toWeb(req) as ReadableStream<Uint8Array>, duplex: 'half' } : {}),
    });
    const response = await serve(request, (level) => level === 'read' || (sameOrigin && (level === 'write' || level === 'ingest')));
    response.headers.forEach((value, key) => res.setHeader(key, value));
    res.statusCode = response.status;
    res.end(await response.text());
  };
}
