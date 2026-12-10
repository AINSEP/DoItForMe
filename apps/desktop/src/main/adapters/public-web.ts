import { CommandRefusal } from '@difm/commands';
import type { LookupAddress } from 'node:dns';
import { lookup } from 'node:dns/promises';
import { request as httpRequest, type IncomingMessage } from 'node:http';
import { request as httpsRequest } from 'node:https';
import { BlockList, isIP } from 'node:net';
import { webSource } from './web-source.ts';

const excludedV4 = new BlockList();
for (const [address, range] of [
  ['0.0.0.0', 8], ['10.0.0.0', 8], ['100.64.0.0', 10], ['127.0.0.0', 8],
  ['169.254.0.0', 16], ['172.16.0.0', 12], ['192.0.0.0', 24], ['192.0.2.0', 24],
  ['192.88.99.0', 24], ['192.168.0.0', 16], ['198.18.0.0', 15], ['198.51.100.0', 24],
  ['203.0.113.0', 24], ['224.0.0.0', 3],
] as const) excludedV4.addSubnet(address, range, 'ipv4');

const globalV6 = new BlockList();
globalV6.addSubnet('2000::', 3, 'ipv6');
const excludedV6 = new BlockList();
for (const [address, range] of [['2001::', 23], ['2001:db8::', 32], ['2002::', 16], ['3fff::', 20]] as const) {
  excludedV6.addSubnet(address, range, 'ipv6');
}

function isPublicAddress({ address }: { address: string }) {
  if (isIP(address) === 4) return !excludedV4.check(address, 'ipv4');
  return isIP(address) === 6 && globalV6.check(address, 'ipv6') && !excludedV6.check(address, 'ipv6');
}

function publicUrl({ value }: { value: string }): URL {
  const url = new URL(value);
  if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password || url.href.length > 2048) {
    throw new CommandRefusal('INPUT', 'Use a public HTTP or HTTPS URL without credentials.');
  }
  if (/(^|\.)(localhost|local|internal|home\.arpa)\.?$/iu.test(url.hostname)) {
    throw new CommandRefusal('INPUT', 'Local network addresses are unavailable.');
  }
  return url;
}

async function publicAddresses({ url, resolve, signal }: { url: URL; resolve: typeof lookup; signal: AbortSignal }) {
  const host = url.hostname.replace(/^\[|\]$/gu, '');
  const family = isIP(host);
  const answers = family ? [{ address: host, family }] : await new Promise<LookupAddress[]>((done, fail) => {
    const abort = () => fail(signal.reason);
    signal.addEventListener('abort', abort, { once: true });
    void resolve(host, { all: true }).then(done, fail).finally(() => signal.removeEventListener('abort', abort));
  });
  signal.throwIfAborted();
  if (!answers.length || answers.some((answer) => !isPublicAddress(answer))) throw new CommandRefusal('INPUT', 'The host does not resolve exclusively to public IP addresses.');
  return answers;
}

function openResponse({ url, addresses, signal, request, headers }: {
  url: URL; addresses: Awaited<ReturnType<typeof publicAddresses>>; signal: AbortSignal;
  request: typeof httpRequest; headers?: Record<string, string>;
}) {
  return new Promise<IncomingMessage>((done, fail) => {
    request(url, {
      method: 'GET', signal, agent: false,
      headers: { 'User-Agent': 'DoItForMe/0.0.1 (https://github.com/AINSEP/DoItForMe)', Accept: 'application/geo+json, application/json, text/plain, text/html, */*', ...headers },
      lookup: (_hostname, options, callback) => {
        const preferred = addresses.find(({ family }) => family === 4) ?? addresses[0]!;
        if (options.all) callback(null, addresses);
        else callback(null, preferred.address, preferred.family);
      },
    }, done).on('error', fail).end();
  });
}

async function readText({ response, maxBytes }: { response: IncomingMessage; maxBytes: number }) {
  const contentType = response.headers['content-type']?.split(';', 1)[0]?.trim() ?? '';
  if (!/^(?:text\/[\w.+-]+|application\/(?:json|xml|[\w.+-]+\+(?:json|xml)))$/iu.test(contentType)) {
    response.destroy();
    throw new CommandRefusal('INPUT', 'This URL did not return a text document.');
  }
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of response as AsyncIterable<Buffer>) {
    size += chunk.length;
    if (size > maxBytes) throw new CommandRefusal('INPUT', 'The response exceeded the download limit.');
    chunks.push(chunk);
  }
  return { contentType, text: Buffer.concat(chunks, size).toString('utf8') };
}

export function bindPublicWeb({ resolve = lookup, http = httpRequest, https = httpsRequest } = {}) {
  return async ({ url: input, signal: caller, maxBytes = 512 * 1024, log, headers }: {
    url: string; signal: AbortSignal; maxBytes?: number; headers?: Record<string, string>; log: (entry: { origin: string; status?: number }) => void;
  }) => {
    const signal = AbortSignal.any([caller, AbortSignal.timeout(12_000)]);
    let url = publicUrl({ value: input });
    for (let redirects = 0; redirects <= 4; redirects++) {
      log({ origin: url.origin });
      signal.throwIfAborted();
      const addresses = await publicAddresses({ url, resolve, signal });
      const response = await openResponse({ url, addresses, signal, request: url.protocol === 'https:' ? https : http, headers });
      const status = response.statusCode ?? 0;
      log({ origin: url.origin, status });
      const location = response.headers.location;
      if ([301, 302, 303, 307, 308].includes(status) && location) {
        response.destroy();
        url = publicUrl({ value: new URL(location, url).href });
        continue;
      }
      if (status < 200 || status >= 300) {
        response.destroy();
        throw new CommandRefusal('INPUT', `The remote server returned HTTP ${status}.`);
      }
      const body = await readText({ response, maxBytes });
      return { ...webSource({ responseUrl: url, ...body }), ...body };
    }
    throw new CommandRefusal('INPUT', 'The web request exceeded the redirect limit.');
  };
}

export type PublicWeb = ReturnType<typeof bindPublicWeb>;

/** A single read-only probe with pinned public DNS. The response body is discarded. */
export async function probePublicHttps({ url: input, headers, signal }: {
  url: string; headers: Record<string, string>; signal: AbortSignal;
}) {
  const url = publicUrl({ value: input });
  if (url.protocol !== 'https:') throw new CommandRefusal('INPUT', 'Credential checks require HTTPS.');
  const addresses = await publicAddresses({ url, resolve: lookup, signal });
  const response = await openResponse({ url, addresses, signal, request: httpsRequest, headers });
  response.destroy();
  return response.statusCode ?? 0;
}
