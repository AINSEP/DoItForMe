import { readRoute, subscribeRoute } from '@difm/contracts/route-location';
import { createBrowserObservabilityPort } from '@jini-ai/observability';
import { recordPage, recordWindowErrors } from '@jini-ai/observability/browser';
import { DIFM_PANELS } from '@difm/contracts';
import { observabilityPath } from '../../contracts/observability.ts';
import { browserObservabilityFetch } from '../bridge.ts';

const pagePatterns = new Set(DIFM_PANELS.map(({ id }) => '/' + id));
function pagePattern() {
  const path = readRoute().split('?')[0] ?? '/';
  return pagePatterns.has(path) ? path : '/workspace';
}

export function recordWorkspacePage() {
  const port = createBrowserObservabilityPort({ path: observabilityPath + '/browser' }, {
    fetch: browserObservabilityFetch(), appName: 'Do It For Me',
  });
  const pages = recordPage({ observability: port, page: pagePattern() }, { signals: port });
  const detach = recordWindowErrors({ observability: port, environment: window });
  const moved = () => pages.moved({ page: pagePattern() });
  const stop = subscribeRoute(moved);
  window.addEventListener('pagehide', () => {
    stop();
    detach();
    pages.dispose();
    void port.flush().finally(() => port.dispose());
  }, { once: true });
}
