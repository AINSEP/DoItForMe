import { CommandRefusal } from '@difm/commands';
import type { ImageUrlResult } from '@difm/contracts';
import type { GuardedHttpRequired } from '@jini-ai/core/contracts/runtime';
import { createHttpClient, EgressRefusedError } from '@jini-ai/platform/http/guarded';
import { BlockList, isIP } from 'node:net';
import { webSource } from './web-source.ts';

import type { ObservabilityPort } from '@jini-ai/core/contracts/observability';
import { trackFetch } from '@jini-ai/observability';

type NodePorts = Pick<GuardedHttpRequired, 'dns' | 'clock' | 'transport'> & { observability?: ObservabilityPort };
type WebLog = (entry: { origin: string; status?: number }) => void;

const timeoutMs = 12_000;
const maxRedirects = 4;
const accept = 'application/geo+json, application/json, text/plain, text/html, */*';
const redirectStatuses = new Set([301, 302, 303, 307, 308]);

// The desktop limits sources to globally routed addresses, including ranges
// that the shared private-address guard allows for other hosts.
const excludedV4 = new BlockList();
for (const [address, range] of [
  ['192.0.0.0', 24], ['192.0.2.0', 24], ['192.88.99.0', 24],
  ['198.18.0.0', 15], ['198.51.100.0', 24], ['203.0.113.0', 24],
] as const) excludedV4.addSubnet(address, range, 'ipv4');

const globalV6 = new BlockList();
globalV6.addSubnet('2000::', 3, 'ipv6');
const excludedV6 = new BlockList();
for (const [address, range] of [['2001::', 23], ['2001:db8::', 32], ['2002::', 16], ['3fff::', 20]] as const) {
  excludedV6.addSubnet(address, range, 'ipv6');
}

function assertRoutable(address: string) {
  const family = isIP(address);
  const allowed = family === 4
    ? !excludedV4.check(address, 'ipv4')
    : family === 6 && globalV6.check(address, 'ipv6') && !excludedV6.check(address, 'ipv6');
  if (!allowed) throw new CommandRefusal('INPUT', 'The host does not resolve exclusively to public IP addresses.');
}

function assertPublicHostname(hostname: string) {
  if (/(^|\.)(localhost|local|internal|home\.arpa)\.?$/iu.test(hostname)) {
    throw new CommandRefusal('INPUT', 'Local network addresses are unavailable.');
  }
}

function publicUrl(value: string): URL {
  const url = new URL(value);
  if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password || url.href.length > 2048) {
    throw new CommandRefusal('INPUT', 'Use a public HTTP or HTTPS URL without credentials.');
  }
  assertPublicHostname(url.hostname);
  return url;
}

type ImageProblem = Extract<ImageUrlResult, { problem: unknown }>['problem'];

class ImageRefusal extends Error {
  readonly problem: ImageProblem;
  constructor(problem: ImageProblem) {
    super(problem);
    this.problem = problem;
  }
}

function secureUrl(value: string, base?: URL): URL {
  const url = URL.parse(value, base);
  if (!url || url.protocol !== 'https:' || url.username || url.password) throw new ImageRefusal('https');
  return url;
}

function guardedClient({ dns, clock, transport, maxBytes, log, probe, secure, observability }: NodePorts & {
  maxBytes: number; log?: WebLog; probe: boolean; secure?: boolean;
}) {
  const { openPinned } = transport;
  if (!openPinned) throw new Error('Public web requests require a streaming HTTP transport.');
  const open = (_url: string, { input }: { input: Parameters<typeof openPinned>[0]; method: string }) => openPinned.call(transport, input);
  const openObserved = observability ? trackFetch({ fetch: open, observability }) : open;
  return createHttpClient({
    clock,
    dns: { resolve: async (input) => {
      assertPublicHostname(input.hostname);
      const addresses = await dns.resolve(input);
      addresses.forEach(assertRoutable);
      return addresses;
    } },
    transport: {
      requestPinned: (input) => transport.requestPinned(input),
      openPinned: async (input) => {
        const url = publicUrl(input.request.url);
        assertRoutable(input.peer.ip);
        log?.({ origin: url.origin });
        const response = await openObserved(url.href, { input, method: input.request.method });
        try {
          log?.({ origin: url.origin, status: response.status });
          if (!probe && redirectStatuses.has(response.status) && response.headers.location) {
            if (secure) secureUrl(response.headers.location, url);
            publicUrl(new URL(response.headers.location, url).href);
          }
          return response;
        } catch (error) {
          response.close();
          throw error;
        }
      },
    },
    userAgent: 'DoItForMe/0.0.1 (https://github.com/AINSEP/DoItForMe)',
    policy: { allowedSchemes: probe || secure ? ['https'] : ['http', 'https'], denyPrivateAddresses: true, devHostAllowlist: [],
      maxRedirects, connectTimeoutMs: timeoutMs, maxResponseBytes: maxBytes, maxDecompressedBytes: maxBytes },
  });
}

function rethrowWebFailure(error: unknown): never {
  if (error instanceof EgressRefusedError) throw new CommandRefusal('INPUT', error.callerSafeMessage);
  throw error;
}

async function readBytes(body: AsyncIterable<Uint8Array>) {
  const chunks: Uint8Array[] = [];
  try {
    for await (const chunk of body) chunks.push(chunk);
  } catch (error) {
    // The streaming guard reports a body overflow as a plain Error.
    if (error instanceof Error && error.message === 'Response exceeded the size limit.') {
      throw new CommandRefusal('INPUT', 'The response exceeded the download limit.');
    }
    throw error;
  }
  return Buffer.concat(chunks);
}

export function bindPublicWeb(ports: NodePorts) {
  return async ({ url: input, signal, maxBytes = 512 * 1024, log, headers }: {
    url: string; signal: AbortSignal; maxBytes?: number; headers?: Record<string, string>; log: WebLog;
  }) => {
    const client = guardedClient({ ...ports, maxBytes, log, probe: false });
    return client.withBody({
      request: { url: publicUrl(input).href, method: 'GET', headers: { Accept: accept, ...headers },
        timeoutMs, totalDeadlineMs: timeoutMs, signal, maxResponseBytes: maxBytes },
      consume: async ({ status, headers: responseHeaders, finalUrl, body }) => {
        if (redirectStatuses.has(status) && responseHeaders.location) {
          throw new CommandRefusal('INPUT', 'The web request exceeded the redirect limit.');
        }
        if (status < 200 || status >= 300) throw new CommandRefusal('INPUT', `The remote server returned HTTP ${status}.`);
        const contentType = responseHeaders['content-type']?.split(';', 1)[0]?.trim() ?? '';
        if (!/^(?:text\/[\w.+-]+|application\/(?:json|xml|[\w.+-]+\+(?:json|xml)))$/iu.test(contentType)) {
          throw new CommandRefusal('INPUT', 'This URL did not return a text document.');
        }
        const text = (await readBytes(body)).toString('utf8');
        return { ...webSource({ responseUrl: new URL(finalUrl), contentType, text }), contentType, text };
      },
    }).catch(rethrowWebFailure);
  };
}

const imageLimit = 2_000_000;
const imageSignatures = [
  ['image/png', /^\x89PNG\r\n\x1a\n/u], ['image/jpeg', /^\xff\xd8\xff/u],
  ['image/gif', /^GIF8[79]a/u], ['image/webp', /^RIFF[\s\S]{4}WEBP/u],
] as const;

/** The type comes from the file's first bytes; the server's content-type header is ignored. */
function imageDataUrl(bytes: Buffer) {
  const start = bytes.toString('latin1', 0, 12);
  const type = imageSignatures.find(([, signature]) => signature.test(start))?.[0];
  if (!type) throw new ImageRefusal('type');
  return `data:${type};base64,${bytes.toString('base64')}`;
}

async function readImageBody({ status, headers, body }: {
  status: number; headers: Record<string, string | undefined>; body: AsyncIterable<Uint8Array>;
}) {
  if (status < 200 || status >= 300) throw new ImageRefusal('unreachable');
  if (Number(headers['content-length']) > imageLimit) throw new ImageRefusal('size');
  const bytes = await readBytes(body).catch((error: unknown) => {
    // readBytes refuses only an oversized body.
    throw error instanceof CommandRefusal ? new ImageRefusal('size') : error;
  });
  return imageDataUrl(bytes);
}

function imageProblem(error: unknown): ImageProblem {
  if (error instanceof ImageRefusal) return error.problem;
  // Past the https checks, the guards refuse only hosts and addresses that are not public.
  return error instanceof EgressRefusedError || error instanceof CommandRefusal ? 'private' : 'unreachable';
}

/** A binary sibling of bindPublicWeb: https on every hop, no cookies or referrer, and nothing logged. */
export function bindPublicImage(ports: NodePorts) {
  const client = guardedClient({ ...ports, maxBytes: imageLimit, probe: false, secure: true });
  return async ({ url, signal }: { url: string; signal?: AbortSignal }): Promise<ImageUrlResult> => {
    try {
      const image = await client.withBody({
        request: { url: secureUrl(url).href, method: 'GET', headers: { Accept: 'image/png, image/jpeg, image/gif, image/webp' },
          timeoutMs, totalDeadlineMs: timeoutMs, signal, maxResponseBytes: imageLimit },
        consume: readImageBody,
      });
      return { image };
    } catch (error) {
      signal?.throwIfAborted();
      return { problem: imageProblem(error) };
    }
  };
}

/** A single read-only probe with pinned public DNS. The response body is discarded. */
export function bindPublicHttpsProbe(ports: NodePorts) {
  const client = guardedClient({ ...ports, maxBytes: 1, probe: true });
  return async ({ url: input, headers, signal }: { url: string; headers: Record<string, string>; signal: AbortSignal }) => {
    const url = publicUrl(input);
    if (url.protocol !== 'https:') throw new CommandRefusal('INPUT', 'Credential checks require HTTPS.');
    return client.withBody({
      request: { url: url.href, method: 'GET', headers: { Accept: accept, ...headers }, timeoutMs, signal },
      consume: async ({ status }) => status,
    }, { redirect: 'manual' }).catch(rethrowWebFailure);
  };
}
