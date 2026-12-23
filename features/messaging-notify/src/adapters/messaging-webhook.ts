import type { ChatFailureReporter } from '@difm/contracts';
import type { WebhookRequest, WebhookResponse } from '../core/messaging/ports.js';

type Incoming = {
  url: URL; method?: string; header: (name: string) => string | undefined;
  readBody: () => Promise<Uint8Array | undefined>; signal: AbortSignal;
};

export type WebhookListener = (input: {
  port: number; active: () => boolean; signal: AbortSignal;
  dispatch: (request: Incoming) => Promise<{ status: number; body?: string }>;
  report: (operation: 'receive' | 'listen', error: unknown) => void;
}) => { problem: () => string | null; stop: () => void; drain: () => Promise<void> };

type ListenerPorts = {
  id: string; config: { port: number; signatureHeader: string }; active: () => boolean; signal: AbortSignal;
  report?: ChatFailureReporter; openListener: WebhookListener;
  receive: (input: { request: WebhookRequest; signal: AbortSignal }) => Promise<WebhookResponse>;
};

async function readRequest(incoming: Incoming, signatureHeader: string): Promise<WebhookRequest | WebhookResponse> {
  if (incoming.method === 'GET') {
    if (incoming.url.search.length > 1024) return { status: 400 } as const;
    return { method: 'GET', query: incoming.url.search } as const;
  }
  const signature = incoming.header(signatureHeader);
  if (typeof signature !== 'string' || signature.length > 256) return { status: 403 } as const;
  const body = await incoming.readBody();
  return body === undefined ? { status: 413 } : { method: 'POST', body: Buffer.from(body).toString('base64'), signature };
}

function bindMinuteLimit() {
  let requests = 0;
  let resetAt = 0;
  return () => {
    const at = Date.now();
    if (at >= resetAt) {
      resetAt = at + 60_000;
      requests = 0;
    }
    return ++requests <= 120;
  };
}

export function bindWebhookListener({ id, config, active, signal, report, receive, openListener }: ListenerPorts) {
  let pending = false;
  const admits = bindMinuteLimit();
  const path = '/messaging/' + id;
  return openListener({ port: config.port, active, signal,
    report: (operation, error) => report?.({ operation: 'messaging.webhook.' + operation, error }),
    dispatch: async (incoming) => {
      if (incoming.url.pathname !== path || !active() || signal.aborted) return { status: 404 };
      if (incoming.method !== 'GET' && incoming.method !== 'POST') return { status: 405 };
      if (pending) return { status: 503 };
      if (!admits()) return { status: 429 };
      pending = true;
      try {
        const request = await readRequest(incoming, config.signatureHeader);
        return 'status' in request ? request : await receive({ request, signal: incoming.signal });
      } finally {
        pending = false;
      }
    },
  });
}
