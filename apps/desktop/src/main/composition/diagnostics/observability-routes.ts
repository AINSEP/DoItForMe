import type { ObservabilityRoute, ObservabilityRouteAccess } from '@jini-ai/core/contracts/observability-module';
import type { ObservabilityServer } from '@jini-ai/observability/server';
import { mountObservabilityRoutes } from '@jini-ai/observability/routes';
import { readJsonBody } from '@jini-ai/core/contracts/server';
import { z } from 'zod';
import { observabilityPath, observabilitySelfTestPath } from '../../../contracts/observability.ts';
import { createCheckedIpc } from '../transport/handle-ipc.ts';
import type { Diagnostics } from './index.ts';

function failed(status: number, code: string, message: string) {
  return Response.json({ error: { code, message } }, { status });
}

const emptyObject = z.strictObject({});

function selfTestRoute(server: ObservabilityServer): ObservabilityRoute {
  return {
    id: 'self_test', path: observabilitySelfTestPath.slice(observabilityPath.length), method: 'POST', access: 'write',
    handler: async ({ request }) => {
      const body = await readJsonBody({ request }, { maxBytes: 1024 });
      if (request.headers.get('content-type')?.split(';')[0] !== 'application/json' || !body.ok || !emptyObject.safeParse(body.value).success) {
        return failed(400, 'OBSERVABILITY_INPUT', 'Send an empty JSON object.');
      }
      if (!server.selfTest) return failed(503, 'OBSERVABILITY_UNAVAILABLE', 'The local trace store is unavailable.');
      return Response.json(await server.selfTest());
    },
  };
}

export function createObservabilityRoutes(diagnostics: Diagnostics, origin: string) {
  const server = diagnostics.localObservability;
  const routes = new Map<string, ObservabilityRoute>();
  const mount = (route: ObservabilityRoute) => routes.set(route.method + ' ' + observabilityPath + route.path, route);
  if (server) {
    mountObservabilityRoutes({ host: { mount }, reader: server.reader }, {
      clear: server.clear, exportStatus: () => server.exportStatus(), losses: () => server.readLosses(),
      ingest: { observability: diagnostics.browserObservability ?? server.recorder.observability, signals: server.recorder, appName: 'Do It For Me' },
      origin: { originPolicy: { isSameOrigin: ({ req }) => req.headers?.origin === origin } },
      onError: ({ error, errorId }) => { diagnostics.reporter.record({ operation: 'observability.route', step: 'observability.route', error }, { errorId }); },
    });
    mount(selfTestRoute(server));
    mount({ id: 'status', path: '', method: 'GET', access: 'read',
      handler: () => Response.json({ recording: server.recording, canRunSelfTest: server.recording && Boolean(server.selfTest) }) });
  }
  return (request: Request, allowed: (access: ObservabilityRouteAccess) => boolean) => {
    const route = routes.get(request.method + ' ' + new URL(request.url).pathname);
    if (!route) return failed(404, 'OBSERVABILITY_ROUTE', 'That observability route is unavailable.');
    if (!allowed(route.access)) return failed(403, 'DIFM_UNTRUSTED', 'Open the workspace to access local observability.');
    return route.handler({ request, params: {} });
  };
}

const localOrigin = 'https://difm.local';
const routeInput = z.strictObject({
  path: z.string().max(2048).startsWith(observabilityPath + '/'),
  method: z.enum(['GET', 'POST']), body: z.string().max(64 * 1024).optional(),
});

export function bindObservabilityIpc(ports: Parameters<typeof createCheckedIpc>[0], diagnostics: Diagnostics) {
  const serve = createObservabilityRoutes(diagnostics, localOrigin);
  const ipc = createCheckedIpc(ports);
  ipc.handlePort('difm:observability:request', routeInput, async ({ path, method, body }) => {
    const request = new Request(localOrigin + path, {
      method, ...(method === 'POST' ? { body } : {}),
      headers: { origin: localOrigin, 'content-type': 'application/json' },
    });
    const response = await serve(request, (access) => access === 'read' || access === 'write' || access === 'ingest');
    return { status: response.status, body: await response.text() };
  });
}
