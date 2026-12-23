import type { bindEventReceiver } from '../../core/event-links/receiver.ts';
import type { EventLink, EventProof } from '../../core/event-links/types.ts';

const outcomeStatus = { accepted: 202, missing: 404, unauthenticated: 403, unavailable: 503 } as const;

type Request = {
  url: URL; method?: string; header: (name: string) => string | undefined;
  readBody: () => Promise<Uint8Array | undefined>; signal: AbortSignal;
};

function readProof(header: Request['header']): EventProof {
  return {
    standard: { id: header('webhook-id'), timestamp: header('webhook-timestamp'), signature: header('webhook-signature') },
    github: { signature: header('x-hub-signature-256') },
  };
}

function bindEventRateLimit(now: () => number) {
  const count = new Map<string | undefined, number>();
  let resetAt = 0;
  return (linkId?: string) => {
    const at = now();
    if (at >= resetAt) {
      count.clear();
      resetAt = at + 60_000;
    }
    const next = (count.get(linkId) ?? 0) + 1;
    if (next > (linkId ? 120 : 60)) return false;
    count.set(linkId, next);
    return true;
  };
}

function activeLink(url: URL, findLink: (id: string) => EventLink | undefined) {
  const id = /^\/event-links\/([a-z0-9-]{1,64})$/u.exec(url.pathname)?.[1];
  const link = id ? findLink(id) : undefined;
  return link?.paused === false ? link : undefined;
}

export function bindTaskEventWebhook({ findLink, receive, now }: {
  findLink: (id: string) => EventLink | undefined; receive: ReturnType<typeof bindEventReceiver>; now: () => number;
}) {
  const admits = bindEventRateLimit(now);
  return async (request: Request) => {
    const active = activeLink(request.url, findLink);
    if (!admits(active?.id)) return { status: 429 };
    if (!active) return { status: 404 };
    if (request.method !== 'POST') return { status: 405 };
    const body = await request.readBody();
    if (body === undefined) return { status: 413 };
    if (request.signal.aborted) return { status: 503 };
    const outcome = await receive({ linkId: active.id, body, proof: readProof(request.header) });
    return { status: outcomeStatus[outcome] };
  };
}
