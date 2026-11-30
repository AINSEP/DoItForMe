import { timingSafeEqual } from 'node:crypto';
import { createServer } from 'node:http';
import type { AssistantBridgeAppPort } from '@jini-ai/daemon/host';

type PreparedBridge = Awaited<ReturnType<AssistantBridgeAppPort['prepare']>>;

function listenWithoutRoutes({ host, port }: Parameters<PreparedBridge['listen']>[0]): ReturnType<PreparedBridge['listen']> {
  const server = createServer((_request, response) => response.writeHead(404).end());
  return new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen({ host, port }, () => {
      server.removeListener('error', reject);
      const address = server.address();
      if (!address || typeof address === 'string') {
        server.close();
        reject(new Error('Could not bind the assistant host.'));
        return;
      }
      resolve({
        url: `http://${host}:${address.port}`,
        close: () => new Promise<void>((done, fail) => {
          server.close((error) => error ? fail(error) : done());
          server.closeAllConnections();
        }),
      });
    });
  });
}

/** Jini requires a listener lease even without tools. No routes or body parser are mounted. */
export const assistantBridgeLease: AssistantBridgeAppPort = {
  prepare: () => ({
    routeHost: {
      context: { originPolicy: { isSameOrigin: () => false } },
      reportInternalError: () => { throw new Error('Assistant HTTP routes are not mounted.'); },
      scheduler: {
        every: ({ callback, intervalMs }) => setInterval(callback, intervalMs),
        cancel: ({ handle }) => clearInterval(handle as NodeJS.Timeout),
      },
      timingSafeEqual: ({ left, right }) => timingSafeEqual(left, right),
      jsonBodyMaxBytes: 0,
    },
    mount: () => {},
    listen: listenWithoutRoutes,
  }),
};
