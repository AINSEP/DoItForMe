import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { actionContext, checkedFetch, deepInfraImages, readJson, saveResponse } from './media.mjs';
import { servePluginStdio } from '@jini-ai/agent-plugins/lifecycle';

import { IMAGE_MODELS, quoteImageCost } from '@jini-ai/integrations/media-providers/catalog';

const models = IMAGE_MODELS.filter(({ provider, caps }) =>
  (provider === 'deepinfra' || (provider === 'openai' && caps.includes('inpaint')))
  && caps.includes('t2i') && caps.includes('i2i'));
const sizes = ['1024x1024', '1536x1024', '1024x1536'] as const;
const maxImage = 16 * 1024 * 1024;
const parameters = {
  type: 'object', additionalProperties: false, required: ['prompt'],
  properties: {
    prompt: { type: 'string', minLength: 1, maxLength: 4000 },
    provider: { enum: ['deepinfra', 'openai'] },
    model: { enum: models.map(({ id }) => id) },
    size: { enum: sizes }, count: { type: 'integer', minimum: 1, maximum: 4 },
    seed: { type: 'integer', minimum: 0, maximum: 2147483647 },
    imageReference: { type: 'string', description: 'An attached, shared, or chat-linked LIB image reference' },
  },
};

function validInteger(value: unknown, minimum: number, maximum: number): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value >= minimum && value <= maximum;
}

function validProviderOptions(provider: unknown, model: unknown, seed: unknown): model is string {
  if (!models.some((row) => row.provider === provider && row.id === model)) return false;
  if (provider === 'openai') return seed === undefined;
  return provider === 'deepinfra' &&
    (seed === undefined || validInteger(seed, 0, 2147483647));
}

function validReference(value: unknown) {
  return value === undefined || (typeof value === 'string' && /^LIB:[0-9a-f-]{36}$/u.test(value));
}

function estimate(provider: string, model: string, size: unknown, count: number, imageReference: unknown) {
  // The source file is staged only after approval. Keep the one-megapixel input
  // estimate for edits and include the prompt allowance in the displayed price.
  const result = quoteImageCost({ provider, model, size: String(size), count, quality: 'medium',
    referenceImages: imageReference && provider === 'deepinfra' ? [{ width: 1024, height: 1024 }] : [] });
  if (provider === 'openai') {
    // Older saved choices lack a published quote. Keep the prior medium-quality estimate.
    const output = result.status === 'quoted' ? result.maxUsd : (size === '1024x1024' ? 0.034 : 0.05) * count;
    return output + (imageReference ? 0.03 : 0.005);
  }
  if (result.status !== 'quoted') throw new Error('No price is available for this image request.');
  return result.maxUsd;
}

function defaultModel(provider: unknown) {
  const options = models.filter((row) => row.provider === provider);
  return (options.find((row) => row.default) ?? options[0])?.id;
}

function validPrompt(prompt: unknown): prompt is string {
  return typeof prompt === 'string' && Boolean(prompt.trim()) && prompt.length <= 4000;
}

function imageOptions(args: Record<string, unknown>) {
  const { provider, prompt, size, count, seed, imageReference } = { provider: 'deepinfra', size: '1024x1024', count: 1, ...args } as Record<string, unknown>;
  const model = args['model'] ?? defaultModel(provider);
  if (!validPrompt(prompt) || !sizes.some((value) => value === size) || !validInteger(count, 1, 4) ||
      !validProviderOptions(provider, model, seed) || !validReference(imageReference) ||
      Object.keys(args).some((key) => !Object.hasOwn(parameters.properties, key))) {
    throw new Error('Check the prompt, provider, model, size, count, image reference and seed. OpenAI does not support seed.');
  }
  return { provider, prompt, size, count, seed, imageReference, model };
}

function quote(args: Record<string, unknown>) {
  const { provider, prompt, size, count, seed, imageReference, model } = imageOptions(args);
  return {
    credential: provider, estimatedUsd: estimate(String(provider), model, size, count, imageReference),
    label: imageReference ? 'Edit image' : 'Generate images',
    arguments: { provider, model, prompt: prompt.trim(), size, count, seed, imageReference },
  };
}

type ImageRequest = ReturnType<typeof quote>['arguments'];

async function requestOpenAI(
  { model, prompt, size, count }: ImageRequest,
  { headers, source, mime, signal }: { headers: Record<string, string>; source?: Buffer; mime?: string; signal: AbortSignal },
) {
  const fields = { model, prompt, size, n: count, quality: 'medium' };
  if (!source) return checkedFetch('https://api.openai.com/v1/images/generations', { method: 'POST',
    headers: { ...headers, 'Content-Type': 'application/json' }, signal, body: JSON.stringify(fields) });
  const body = new FormData();
  for (const [key, value] of Object.entries(fields)) body.set(key, String(value));
  body.set('image', new Blob([new Uint8Array(source)], { type: mime }), 'reference.' + mime?.split('/')[1]);
  return checkedFetch('https://api.openai.com/v1/images/edits', { method: 'POST', headers, body, signal });
}

function downloadAddress(value: unknown) {
  const url = typeof value === 'string' ? URL.parse(value) : null;
  if (!url || url.protocol !== 'https:' || url.port || url.username || url.password ||
      !['api.deepinfra.com', 'images.deepinfra.com', 'shared.deepinfra.com', 'cdn.deepinfra.com'].includes(url.hostname)) {
    throw new Error('The provider returned an unsupported image download address.');
  }
  return url;
}

async function saveOpenAIImage(image: { b64_json?: unknown; url?: unknown }, file: string, signal: AbortSignal) {
  if (typeof image?.b64_json === 'string') {
    const bytes = Buffer.from(image.b64_json, 'base64');
    if (bytes.length < 12 || bytes.length > maxImage) throw new Error('The provider returned invalid image data.');
    const extension = imageExtension(bytes);
    await writeFile(file, bytes, { flag: 'wx', mode: 0o600 });
    return extension;
  }
  const url = downloadAddress(image?.url);
  const download = await checkedFetch(url.href, { signal });
  await saveResponse(download, file, maxImage, signal);
  return imageExtension(await readFile(file));
}

async function saveImages(directory: string, count: number, save: (index: number, file: string) => Promise<string>) {
  const assets = [];
  for (let index = 0; index < count; index += 1) {
    const file = `image-${index + 1}`;
    const extension = await save(index, path.join(directory, file));
    assets.push({ file, name: `Generated image ${index + 1}.${extension}`, kind: 'image' });
  }
  return { assets };
}

async function generate(args: Record<string, unknown>, requestSignal: AbortSignal) {
  const { arguments: request } = quote(args);
  const { directory, key, headers } = actionContext();
  const signal = AbortSignal.any([requestSignal, AbortSignal.timeout(170_000)]);
  const source = request.imageReference ? await readFile(path.join(directory, 'input-image')) : undefined;
  const mime = process.env['DIFM_PLUGIN_INPUT_MIME'];
  if (request.provider === 'deepinfra') {
    const images = await deepInfraImages({ ...request, size: String(request.size), apiKey: key, source, mime, signal });
    return saveImages(directory, images.length, async (index, file) => {
      const { bytes, suggestedExt } = images[index]!;
      if (bytes.length < 12) throw new Error('The provider returned invalid image data.');
      await writeFile(file, bytes, { flag: 'wx', mode: 0o600 });
      return suggestedExt.slice(1);
    });
  }
  const response = await requestOpenAI(request, { headers, source, mime, signal });
  const { data } = await readJson(response, 90 * 1024 * 1024);
  if (!Array.isArray(data) || data.length !== request.count) throw new Error('The provider returned a different number of images than requested.');
  return saveImages(directory, data.length, (index, file) => saveOpenAIImage(data[index], file, signal));
}

function imageExtension(bytes: Buffer) {
  if (bytes.subarray(0, 8).equals(Buffer.from('89504e470d0a1a0a', 'hex'))) return 'png';
  if (bytes.subarray(0, 3).equals(Buffer.from('ffd8ff', 'hex'))) return 'jpg';
  if (bytes.toString('ascii', 0, 4) === 'RIFF' && bytes.toString('ascii', 8, 12) === 'WEBP') return 'webp';
  throw new Error('The provider returned an unsupported image format.');
}

const server = servePluginStdio({
  serverInfo: { name: 'agent-plugin', version: '1.0.0' },
  tools: {
    'image.quote': { description: 'Estimate the USD cost and normalize arguments for an image generation or edit request.\nUse when: previewing cost and validating provider/model options before calling image.generate.\nDon\'t use when: actually generating or editing images — use image.generate instead; quoting video generation — use video.quote instead.\nArguments: prompt (required, 1-4000 chars), optional provider (deepinfra default, or openai), optional model (choose a listed model for the provider), optional size (1024x1024 default, 1536x1024, 1024x1536), optional count (1-4, default 1), optional seed (0-2147483647, deepinfra only), optional imageReference (LIB:<uuid> for editing).\nReturns: object with credential (provider name), estimatedUsd (number), label ("Edit image" or "Generate images"), and normalized arguments.\nSide effects: none (read-only local calculation); does NOT call external APIs, charge credits, or write files.\nFails when: any field is out of range, unknown properties are supplied, model mismatches provider, seed is passed with openai, or imageReference is not LIB:<uuid> (throws validation Error).\nKeywords: image cost estimate, quote picture generation, image price. Example requests: "How much would it cost to generate 2 logos?"; "Quote editing this photo".', inputSchema: parameters, run: quote },
    'image.generate': { description: 'Generate new images or edit an existing LIB image via DeepInfra or OpenAI and save the outputs.\nUse when: the user asks to create an illustration, photo, logo, or edit an attached/shared LIB image.\nDon\'t use when: only checking estimated cost — use image.quote instead; generating a video or animation — use video.generate instead.\nArguments: prompt (required, 1-4000 chars), optional provider (deepinfra default, or openai), optional model (choose a listed model for the provider), optional size (1024x1024 default, 1536x1024, 1024x1536), optional count (1-4, default 1), optional seed (0-2147483647, deepinfra only), optional imageReference (LIB:<uuid> input image to edit).\nReturns: object with assets array of { file, name, kind: "image" } entries saved in the plugin output directory for Library Media.\nSide effects: sends a paid request to DeepInfra or OpenAI (170 s timeout) and writes PNG/JPG/WEBP files to DIFM_PLUGIN_OUTPUT_DIR; does NOT alter the original imageReference file.\nFails when: parameters fail quote validation, DIFM_PLUGIN_API_KEY or DIFM_PLUGIN_OUTPUT_DIR is unset, the provider returns HTTP errors, unreachable network, invalid JSON, unsupported image format/download URL, MediaProviderError (invalid_download_url, invalid_response), wrong image count, or files exceeding 16 MB.\nKeywords: generate image, edit photo, create illustration. Example requests: "Generate a minimalist logo for my coffee shop"; "Edit this attached photo to make the sky sunset orange".', inputSchema: parameters, run: generate },
  },
});
await server.done;
