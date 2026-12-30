import { createWriteStream } from 'node:fs';
import { Readable, Transform } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import type { ReadableStream as NodeStream } from 'node:stream/web';
import { createMediaDispatchEngine, createMediaProviderRegistry, MediaProviderError, type MediaProviderErrorCode } from '@jini-ai/integrations/media-providers';
import { createNodeMediaHttpClient, nodeMediaGuardedFetch } from '@jini-ai/integrations/media-providers/node';

const mediaRegistry = createMediaProviderRegistry();
const providerFailure = {
  fallback: 'The provider request did not complete. Check provider history before submitting again.',
  invalid_download_url: 'The provider returned an unsupported image download address. Check provider history before submitting again.',
  invalid_response: 'The provider returned an invalid image response. Check provider history before submitting again.',
} as { fallback: string } & Partial<Record<MediaProviderErrorCode, string>>;

export async function deepInfraImages(
  { model, prompt, size, count, seed, apiKey, source, mime, signal }: {
    model: string; prompt: string; size: string; count: number; seed: unknown;
    apiKey: string; source?: Buffer; mime?: string; signal: AbortSignal;
  },
  guardedFetch: Parameters<typeof createMediaDispatchEngine>[0]['guardedFetch'] = nodeMediaGuardedFetch,
) {
  const media = createMediaDispatchEngine({
    registry: mediaRegistry, httpClient: createNodeMediaHttpClient({}), guardedFetch,
  }, { credentials: { deepinfra: { apiKey } }, catalog: mediaRegistry });
  const imageRef = source && { dataUrl: `data:${mime};base64,${source.toString('base64')}` };
  const result = await media.generate({ surface: 'image', model }, {
    prompt, size, count, ...(typeof seed === 'number' ? { seed } : {}),
    ...(imageRef ? { imageRef } : {}), signal,
  }).catch((error: unknown) => {
    // Provider response bodies may contain credentials. Use the error code and keep the original as the cause.
    const copy = error instanceof MediaProviderError ? providerFailure[error.code] : undefined;
    throw new Error(copy ?? providerFailure.fallback, { cause: error });
  });
  if (!result.images) throw new Error('The provider returned no images.');
  return result.images;
}

export function actionContext() {
  const key = process.env['DIFM_PLUGIN_API_KEY'];
  const directory = process.env['DIFM_PLUGIN_OUTPUT_DIR'];
  if (!key || !directory) throw new Error('Generation requires an approved host request and a configured API key.');
  return { directory, key, headers: { Authorization: `Bearer ${key}` } };
}

export async function checkedFetch(url: string, options: RequestInit & { signal: AbortSignal }) {
  let response;
  try { response = await fetch(url, { ...options, redirect: 'error' }); }
  catch { throw new Error('The provider could not be reached or the request was interrupted. Check provider history before submitting again.'); }
  if (!response.ok) {
    await response.body?.cancel();
    throw new Error(`The provider returned HTTP ${response.status}. Check the API key, balance and request options.`);
  }
  return response;
}

export async function readJson(response: Response, limit: number) {
  const chunks: Buffer[] = [];
  let size = 0;
  if (!response.body) throw new Error('The provider returned an empty response.');
  for await (const chunk of Readable.fromWeb(response.body as unknown as NodeStream<Uint8Array>)) {
    size += chunk.length;
    if (size > limit) throw new Error('The provider response is too large.');
    chunks.push(chunk);
  }
  try { return JSON.parse(Buffer.concat(chunks).toString('utf8')); }
  catch { throw new Error('The provider returned invalid JSON.'); }
}

export async function saveResponse(response: Response, file: string, limit: number, signal: AbortSignal) {
  if (!response.body) throw new Error('The provider returned an empty file.');
  let size = 0;
  const bounded = new Transform({ transform(chunk: Buffer, _encoding, next) {
    size += chunk.length;
    if (size > limit) next(new Error('The generated file is too large.'));
    else next(null, chunk);
  } });
  await pipeline(Readable.fromWeb(response.body as unknown as NodeStream<Uint8Array>), bounded, createWriteStream(file, { flags: 'wx', mode: 0o600 }), { signal });
}
