import { createBrowserObservabilityPort } from '@jini-ai/observability';
import { recordPage, recordWindowErrors } from '@jini-ai/observability/browser';
import type { ObservabilityFetch } from '@jini-ai/observability/client';
import { DIFM_PANELS } from '@difm/contracts';
import { observabilityPath } from '../../contracts/observability.ts';
import { readBridge } from '../bridge.ts';

export const observabilityFetch: ObservabilityFetch = async (path, init) => {
  const route = readBridge({ win: window })?.observability;
  if (!route) return fetch(path, init);
  const { status, body } = await route({ path, method: init.method, body: init.body });
  return new Response(body, { status, headers: { 'content-type': 'application/json' } });
};

const pagePatterns = new Set(DIFM_PANELS.map(({ id }) => '/' + id));
function pagePattern() {
  const path = window.location.hash.slice(1).split('?')[0] ?? '/';
  return pagePatterns.has(path) ? path : '/workspace';
}

export function recordWorkspacePage() {
  const send: typeof fetch = (resource, init) => observabilityFetch(String(resource), {
    method: init?.method ?? 'POST', headers: Object.fromEntries(new Headers(init?.headers)),
    ...(typeof init?.body === 'string' ? { body: init.body } : {}),
  });
  const port = createBrowserObservabilityPort({ path: observabilityPath + '/browser' }, { fetch: readBridge({ win: window })?.observability ? send : fetch.bind(window), appName: 'Do It For Me' });
  const pages = recordPage({ observability: port, page: pagePattern() }, { signals: port });
  const detach = recordWindowErrors({ observability: port, environment: window });
  const moved = () => pages.moved({ page: pagePattern() });
  window.addEventListener('hashchange', moved);
  window.addEventListener('pagehide', () => {
    window.removeEventListener('hashchange', moved);
    detach();
    pages.dispose();
    void port.flush().finally(() => port.dispose());
  }, { once: true });
}
