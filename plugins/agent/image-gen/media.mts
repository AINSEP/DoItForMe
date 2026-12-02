import { createWriteStream } from 'node:fs';
import { rename, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { Readable, Transform } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import type { ReadableStream as NodeStream } from 'node:stream/web';

export function actionContext() {
  const key = process.env['DIFM_PLUGIN_API_KEY'];
  const directory = process.env['DIFM_PLUGIN_OUTPUT_DIR'];
  if (!key || !directory) throw new Error('Generation requires an approved host request and a configured API key.');
  return { directory, headers: { Authorization: `Bearer ${key}` } };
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

export async function progress(directory: string, message: string) {
  await writeFile(path.join(directory, 'progress.tmp'), message, { mode: 0o600 });
  await rename(path.join(directory, 'progress.tmp'), path.join(directory, 'progress.txt'));
}
