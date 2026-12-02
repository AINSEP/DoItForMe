import { open, readFile } from 'node:fs/promises';
import path from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { actionContext, checkedFetch, progress, readJson, saveResponse } from './media.mjs';
import { serve } from './rpc.mjs';

const model = 'PrunaAI/p-video';
const endpoint = 'https://api.deepinfra.com/v1/openai/videos';
const ratios = ['16:9', '9:16', '1:1', '4:3', '3:4', '3:2', '2:3'];
const parameters = {
  type: 'object', additionalProperties: false, required: ['prompt'],
  properties: {
    prompt: { type: 'string', minLength: 1, maxLength: 4000 }, model: { const: model },
    seconds: { type: 'integer', minimum: 1, maximum: 10 },
    resolution: { enum: ['720p', '1080p'] }, aspectRatio: { enum: ratios },
    seed: { type: 'integer', minimum: 0, maximum: 2147483647 },
    imageReference: { type: 'string', description: 'An attached, shared, or chat-linked LIB image reference' },
  },
};

function quote(args: Record<string, unknown>) {
  const { prompt, resolution = '720p', aspectRatio = '16:9', seconds = 5, seed, imageReference } = args;
  if (Object.keys(args).some((key) => !Object.hasOwn(parameters.properties, key)) ||
      typeof prompt !== 'string' || !prompt.trim() || prompt.length > 4000 ||
      (args['model'] !== undefined && args['model'] !== model) ||
      (resolution !== '720p' && resolution !== '1080p') || !ratios.some((value) => value === aspectRatio) ||
      typeof seconds !== 'number' || !Number.isInteger(seconds) || seconds < 1 || seconds > 10 ||
      (seed !== undefined && (typeof seed !== 'number' || !Number.isInteger(seed) || seed < 0 || seed > 2147483647)) ||
      (imageReference !== undefined && (typeof imageReference !== 'string' || !/^LIB:[0-9a-f-]{36}$/u.test(imageReference)))) {
    throw new Error('Check the prompt, model, duration, resolution, aspect ratio, image reference and seed.');
  }
  return { credential: 'deepinfra', estimatedUsd: seconds * (resolution === '1080p' ? 0.04 : 0.02),
    label: imageReference ? 'Animate image' : 'Generate video',
    arguments: { prompt: prompt.trim(), model, resolution, aspectRatio, seconds, seed, imageReference } };
}

function jobState(job: unknown) {
  if (!job || typeof job !== 'object' || !('id' in job) || typeof job.id !== 'string' || !/^[\w-]{1,160}$/u.test(job.id) ||
      !('status' in job) || typeof job.status !== 'string') throw new Error('The provider returned an invalid video job.');
  const percent = 'progress' in job && typeof job.progress === 'number' && Number.isFinite(job.progress)
    ? Math.max(0, Math.min(100, Math.floor(job.progress))) : undefined;
  return { id: job.id, status: job.status, percent };
}

async function generate(args: Record<string, unknown>, requestSignal: AbortSignal) {
  const { arguments: { prompt, resolution, aspectRatio, seconds, seed, imageReference } } = quote(args);
  const { directory, headers } = actionContext();
  const signal = AbortSignal.any([requestSignal, AbortSignal.timeout(255_000)]);
  const source = imageReference ? await readFile(path.join(directory, 'input-image')) : undefined;
  const imageUrl = source ? `data:${process.env['DIFM_PLUGIN_INPUT_MIME']};base64,${source.toString('base64')}` : undefined;
  await progress(directory, 'Submitting video job…');
  const body = JSON.stringify({ model, prompt, seconds: String(seconds), size: resolution, aspect_ratio: aspectRatio, seed, image_url: imageUrl });
  let job = jobState(await readJson(await checkedFetch(endpoint, {
    method: 'POST', headers: { ...headers, 'Content-Type': 'application/json' }, body, signal,
  }), 64 * 1024));
  const { id } = job;
  const url = `${endpoint}/${encodeURIComponent(id)}`;
  try {
    while (job.status !== 'completed' && job.status !== 'succeeded') {
      if (!['queued', 'pending', 'in_progress', 'processing', 'running'].includes(job.status)) throw new Error('Video generation ended without a result.');
      const state = job.status === 'queued' || job.status === 'pending' ? 'Queued' : 'Generating video';
      await progress(directory, `${state}${job.percent === undefined ? '…' : ` · ${job.percent}%`}`);
      await delay(5_000, undefined, { signal });
      job = jobState(await readJson(await checkedFetch(url, { headers, signal }), 64 * 1024));
      if (job.id !== id) throw new Error('The provider returned a different job.');
    }
    await progress(directory, 'Downloading generated video…');
    const file = path.join(directory, 'video');
    await saveResponse(await checkedFetch(url + '/content', { headers, signal }), file, 200 * 1024 * 1024, signal);
    const handle = await open(file, 'r');
    try {
      const header = Buffer.alloc(12);
      const { bytesRead } = await handle.read(header);
      if (bytesRead < 12 || header.toString('ascii', 4, 8) !== 'ftyp') throw new Error('The provider returned an unsupported video format.');
    } finally { await handle.close(); }
    return { assets: [{ file: 'video', name: 'Generated video.mp4', kind: 'video' }], jobId: id };
  } catch (error) {
    const reason = error instanceof Error && error.name !== 'AbortError' ? error.message : 'Local polling was interrupted.';
    throw new Error(`${reason.slice(0, 100)} Provider job ${id.slice(0, 100)}. Check provider history before submitting again.`);
  }
}

serve({
  'video.quote': { description: 'Estimate the cost of a video request.', inputSchema: parameters, run: quote },
  'video.generate': { description: 'Submit, poll and download a video after host approval.', inputSchema: parameters, run: generate },
});
