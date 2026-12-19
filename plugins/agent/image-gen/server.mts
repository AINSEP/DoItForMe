import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { actionContext, checkedFetch, deepInfraImages, readJson, saveResponse } from './media.mjs';
import { servePluginStdio } from '@jini-ai/agent-plugins/lifecycle';

const flux = 'black-forest-labs/FLUX-2-pro';
const qwen = 'Qwen/Qwen-Image-3.0-Pro';
const openaiModel = 'gpt-image-1.5';
const sizes = ['1024x1024', '1536x1024', '1024x1536'] as const;
const maxImage = 16 * 1024 * 1024;
const parameters = {
  type: 'object', additionalProperties: false, required: ['prompt'],
  properties: {
    prompt: { type: 'string', minLength: 1, maxLength: 4000 },
    provider: { enum: ['deepinfra', 'openai'] },
    model: { enum: [flux, qwen, openaiModel] },
    size: { enum: sizes }, count: { type: 'integer', minimum: 1, maximum: 4 },
    seed: { type: 'integer', minimum: 0, maximum: 2147483647 },
    imageReference: { type: 'string', description: 'An attached, shared, or chat-linked LIB image reference' },
  },
};

function validInteger(value: unknown, minimum: number, maximum: number): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value >= minimum && value <= maximum;
}

function validProviderOptions(provider: unknown, model: unknown, seed: unknown): model is string {
  if (provider === 'openai') return model === openaiModel && seed === undefined;
  return provider === 'deepinfra' && (model === flux || model === qwen) &&
    (seed === undefined || validInteger(seed, 0, 2147483647));
}

function validReference(value: unknown) {
  return value === undefined || (typeof value === 'string' && /^LIB:[0-9a-f-]{36}$/u.test(value));
}

function estimate(model: string, size: unknown, count: number, imageReference: unknown) {
  const [width, height] = String(size).split('x').map(Number);
  const megapixels = width! * height! / 1_000_000;
  if (model === flux) return (0.03 + Math.max(0, megapixels - 1) * 0.015 + (imageReference ? 0.015 : 0)) * count;
  if (model === qwen) return (0.0344 + (imageReference ? 0.00275 : 0)) * count;
  return (size === '1024x1024' ? 0.034 : 0.05) * count + (imageReference ? 0.03 : 0.005);
}

function quote(args: Record<string, unknown>) {
  const { provider = 'deepinfra', prompt, size = '1024x1024', count = 1, seed, imageReference } = args;
  const model = args['model'] ?? (provider === 'openai' ? openaiModel : flux);
  if (typeof prompt !== 'string' || !prompt.trim() || prompt.length > 4000 ||
      !sizes.some((value) => value === size) || !validInteger(count, 1, 4) ||
      !validProviderOptions(provider, model, seed) || !validReference(imageReference) ||
      Object.keys(args).some((key) => !Object.hasOwn(parameters.properties, key))) {
    throw new Error('Check the prompt, provider, model, size, count, image reference and seed. OpenAI does not support seed.');
  }
  return {
    credential: provider, estimatedUsd: estimate(model, size, count, imageReference),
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

async function saveOpenAIImage(image: { b64_json?: unknown; url?: unknown }, file: string, signal: AbortSignal) {
  if (typeof image?.b64_json === 'string') {
    const bytes = Buffer.from(image.b64_json, 'base64');
    if (bytes.length < 12 || bytes.length > maxImage) throw new Error('The provider returned invalid image data.');
    const extension = imageExtension(bytes);
    await writeFile(file, bytes, { flag: 'wx', mode: 0o600 });
    return extension;
  }
  const url = typeof image?.url === 'string' ? URL.parse(image.url) : null;
  if (!url || url.protocol !== 'https:' || url.port || url.username || url.password ||
      !['api.deepinfra.com', 'images.deepinfra.com', 'shared.deepinfra.com', 'cdn.deepinfra.com'].includes(url.hostname)) {
    throw new Error('The provider returned an unsupported image download address.');
  }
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
    'image.quote': { description: 'Estimate the cost of an image request.', inputSchema: parameters, run: quote },
    'image.generate': { description: 'Generate images after host approval.', inputSchema: parameters, run: generate },
  },
});
await server.done;
