import { open, readFile } from 'node:fs/promises';
import path from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { DEFAULT_POLL_INTERVAL_MS } from '@jini-ai/integrations/media-providers';
import { actionContext, checkedFetch, progress, readJson, saveResponse } from './media.mjs';
import { deepInfraVideoRequest, videoModel as model } from './request.mjs';
import { serve } from './rpc.mjs';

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

function validPrompt(prompt: unknown): prompt is string {
  return typeof prompt === 'string' && Boolean(prompt.trim()) && prompt.length <= 4000;
}

function validInteger(value: unknown, min: number, max: number): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value >= min && value <= max;
}

function validReference(reference: unknown): reference is string | undefined {
  return reference === undefined || (typeof reference === 'string' && /^LIB:[0-9a-f-]{36}$/u.test(reference));
}

function validRatio(value: unknown): value is string {
  return typeof value === 'string' && ratios.includes(value);
}

function validResolution(value: unknown): value is string {
  return parameters.properties.resolution.enum.some((option) => option === value);
}

function videoOptions(args: Record<string, unknown>) {
  const { resolution = '720p', aspectRatio = '16:9', seed } = args;
  if (Object.keys(args).some((key) => !Object.hasOwn(parameters.properties, key)) ||
      (args['model'] !== undefined && args['model'] !== model) ||
      !validResolution(resolution) || !validRatio(aspectRatio) ||
      (seed !== undefined && !validInteger(seed, 0, 2147483647))) return;
  return { resolution, aspectRatio, seed };
}

function quote(args: Record<string, unknown>) {
  const { prompt, seconds = 5, imageReference } = args;
  const options = videoOptions(args);
  if (!options || !validPrompt(prompt) || !validInteger(seconds, 1, 10) || !validReference(imageReference)) {
    throw new Error('Check the prompt, model, duration, resolution, aspect ratio, image reference and seed.');
  }
  const { resolution, aspectRatio, seed } = options;
  return { credential: 'deepinfra', estimatedUsd: seconds * (resolution === '1080p' ? 0.04 : 0.02),
    label: imageReference ? 'Animate image' : 'Generate video',
    arguments: { prompt: prompt.trim(), model, resolution, aspectRatio, seconds, seed, imageReference } };
}

function jobState(job: unknown) {
  if (!job || typeof job !== 'object' || !('id' in job) || typeof job.id !== 'string' || !/^[\w-]{1,160}$/u.test(job.id) ||
      !('status' in job) || typeof job.status !== 'string') throw new Error('The provider returned an invalid video job.');
  const value = 'progress' in job ? job.progress : undefined;
  const percent = percentage(value);
  return { id: job.id, status: job.status, percent };
}

function percentage(value: unknown) {
  return typeof value === 'number' && Number.isFinite(value)
    ? Math.max(0, Math.min(100, Math.floor(value))) : undefined;
}

async function verifyVideo(file: string) {
  const handle = await open(file, 'r');
  try {
    const header = Buffer.alloc(12);
    const { bytesRead } = await handle.read(header);
    if (bytesRead < 12 || header.toString('ascii', 4, 8) !== 'ftyp') throw new Error('The provider returned an unsupported video format.');
  } finally { await handle.close(); }
}

async function readReference(directory: string, imageReference: string | undefined) {
  if (!imageReference) return undefined;
  const source = await readFile(path.join(directory, 'input-image'));
  return `data:${process.env['DIFM_PLUGIN_INPUT_MIME']};base64,${source.toString('base64')}`;
}

async function generate(args: Record<string, unknown>, requestSignal: AbortSignal) {
  const { arguments: { prompt, resolution, aspectRatio, seconds, seed, imageReference } } = quote(args);
  const { directory, headers } = actionContext();
  const signal = AbortSignal.any([requestSignal, AbortSignal.timeout(255_000)]);
  const imageUrl = await readReference(directory, imageReference);
  await progress(directory, 'Submitting video job…');
  const { body, contentType, endpoint } = deepInfraVideoRequest({ prompt, seconds, resolution, aspectRatio, seed, imageUrl });
  let job = jobState(await readJson(await checkedFetch(endpoint, {
    method: 'POST', headers: { ...headers, 'Content-Type': contentType }, body: JSON.stringify(body), signal,
  }), 64 * 1024));
  const { id } = job;
  const url = `${endpoint}/${encodeURIComponent(id)}`;
  try {
    while (job.status !== 'completed' && job.status !== 'succeeded') {
      if (!['queued', 'pending', 'in_progress', 'processing', 'running'].includes(job.status)) throw new Error('Video generation ended without a result.');
      const state = ['queued', 'pending'].includes(job.status) ? 'Queued' : 'Generating video';
      await progress(directory, `${state}${job.percent === undefined ? '…' : ` · ${job.percent}%`}`);
      await delay(DEFAULT_POLL_INTERVAL_MS, undefined, { signal });
      job = jobState(await readJson(await checkedFetch(url, { headers, signal }), 64 * 1024));
      if (job.id !== id) throw new Error('The provider returned a different job.');
    }
    await progress(directory, 'Downloading generated video…');
    const file = path.join(directory, 'video');
    await saveResponse(await checkedFetch(url + '/content', { headers, signal }), file, 200 * 1024 * 1024, signal);
    await verifyVideo(file);
    return { assets: [{ file: 'video', name: 'Generated video.mp4', kind: 'video' }], jobId: id };
  } catch (error) {
    const reason = error instanceof Error && error.name !== 'AbortError' ? error.message : 'Local polling was interrupted.';
    throw new Error(`${reason.slice(0, 100)} Provider job ${id.slice(0, 100)}. Check provider history before submitting again.`);
  }
}

serve({
  'video.quote': { description: 'Estimate the USD cost and normalize parameters for a DeepInfra video generation or image-animation request.\nUse when: calculating estimated price and validating options before invoking video.generate.\nDon\'t use when: submitting and downloading an actual video — use video.generate instead; estimating image generation — use image.quote instead.\nArguments: prompt (required, 1-4000 chars), optional model (use the listed video model), optional seconds (1-10, default 5), optional resolution (720p default at $0.02/s, or 1080p at $0.04/s), optional aspectRatio (16:9 default, 9:16, 1:1, 4:3, 3:4, 3:2, 2:3), optional seed (0-2147483647), optional imageReference (LIB:<uuid> starting frame to animate).\nReturns: object with credential ("deepinfra"), estimatedUsd (number), label ("Animate image" or "Generate video"), and normalized arguments.\nSide effects: none (read-only local estimate); does NOT submit a provider job, spend credits, or write files.\nFails when: any argument is invalid, unknown properties are included, model differs from the listed video model, or imageReference is not LIB:<uuid> (throws validation Error).\nKeywords: video cost estimate, quote video generation, animation price. Example requests: "How much will a 5-second 1080p video cost?"; "Estimate the price to animate this picture".', inputSchema: parameters, run: quote },
  'video.generate': { description: 'Submit a DeepInfra video generation or image-animation job, poll until ready, and download the MP4.\nUse when: the user asks to generate a short video clip from text or animate a starting LIB image.\nDon\'t use when: only checking estimated cost — use video.quote instead; creating still images — use image.generate instead.\nArguments: prompt (required, 1-4000 chars), optional model (use the listed video model), optional seconds (1-10, default 5), optional resolution (720p default, or 1080p), optional aspectRatio (16:9 default, 9:16, 1:1, 4:3, 3:4, 3:2, 2:3), optional seed (0-2147483647), optional imageReference (LIB:<uuid> starting image).\nReturns: object with assets ([{ file: "video", name: "Generated video.mp4", kind: "video" }]) and jobId (provider job ID).\nSide effects: submits a paid job to DeepInfra, polls up to 255 s writing progress.txt updates, and downloads up to 200 MB MP4 to DIFM_PLUGIN_OUTPUT_DIR; does NOT modify the input imageReference.\nFails when: parameters fail quote validation, DIFM_PLUGIN_API_KEY or DIFM_PLUGIN_OUTPUT_DIR is missing, provider HTTP/JSON requests fail, job ID or status is invalid/failed ("Video generation ended without a result."), file exceeds 200 MB or lacks MP4 ftyp header, or polling is interrupted/timed out (throws Error citing Provider job ID).\nKeywords: generate video, animate image, make video clip. Example requests: "Create a 5-second video of waves hitting a cliff"; "Animate this product photo into a short clip".', inputSchema: parameters, run: generate },
});
