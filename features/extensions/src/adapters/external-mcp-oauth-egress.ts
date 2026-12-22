import { classifyAddress, createHttpClient, createNodeGuardedHttpPorts, guardedFetch } from '@jini-ai/platform/http/guarded';
import { isIP } from 'node:net';

export type OAuthEgress = ReturnType<typeof createNodeGuardedHttpPorts>;

const localName = /(^|\.)(localhost|local|internal|home\.arpa)\.?$/iu;
const timeoutMs = 12_000;
const totalDeadlineMs = 30_000;
const maxBytes = 1024 * 1024;
const bare = (hostname: string) => hostname.replace(/^\[|\]$/gu, '');

/** Reads the host text only: private, loopback and link-local IP literals, and local-only names. */
function isLocalHost(hostname: string) {
  const host = bare(hostname);
  return isIP(host) ? classifyAddress({ ip: host }) !== 'public' : localName.test(host);
}

/** The global fetch names a form body's type itself; the guarded one sends only the headers it is given. */
function formHeaders({ body, headers }: RequestInit) {
  const named = new Headers(headers);
  if (body instanceof URLSearchParams && !named.has('content-type')) named.set('content-type', 'application/x-www-form-urlencoded;charset=UTF-8');
  return named;
}

/**
 * Sign-in requests for a server the owner added. Its metadata is untrusted, so every host except the
 * server's own (an owner may add an internal server on purpose) must resolve to public addresses only.
 */
export function bindOwnerServerEgress({ endpoint, egress = createNodeGuardedHttpPorts({}) }: { endpoint: string; egress?: OAuthEgress }) {
  const own = new URL(endpoint).hostname;
  const client = createHttpClient({
    ...egress, userAgent: 'DoItForMe/0.0.1 (https://github.com/AINSEP/DoItForMe)',
    policy: { allowedSchemes: ['https'], denyPrivateAddresses: true, devHostAllowlist: [bare(own)], maxRedirects: 0,
      connectTimeoutMs: timeoutMs, maxResponseBytes: maxBytes, maxDecompressedBytes: maxBytes },
  });
  return {
    // The URL guard cannot wait for DNS; it stops what the host text shows before a browser opens.
    allows: (url: URL) => url.protocol === 'https:' && (url.hostname === own || !isLocalHost(url.hostname)),
    fetch: (url: string, options: RequestInit = {}) => guardedFetch({ client, url, timeoutMs }, {
      ...(options as Parameters<typeof guardedFetch>[1]), headers: formHeaders(options), totalDeadlineMs,
      redirect: options.redirect === 'manual' ? 'manual' : 'error',
    }),
  };
}
