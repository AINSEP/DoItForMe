import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { actionContext, checkedFetch, readJson, saveResponse } from './media.mjs';
import { serve } from './rpc.mjs';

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

function quote(args: Record<string, unknown>) {
  const { provider = 'deepinfra', prompt, size = '1024x1024', count = 1, seed, imageReference } = args;
  const model = args['model'] ?? (provider === 'openai' ? openaiModel : flux);
  if (Object.keys(args).some((key) => !Object.hasOwn(parameters.properties, key)) ||
      typeof prompt !== 'string' || !prompt.trim() || prompt.length > 4000 ||
      (provider !== 'deepinfra' && provider !== 'openai') ||
      !sizes.some((value) => value === size) || typeof count !== 'number' || !Number.isInteger(count) || count < 1 || count > 4 ||
      (seed !== undefined && (provider === 'openai' || typeof seed !== 'number' || !Number.isInteger(seed) || seed < 0 || seed > 2147483647)) ||
      (imageReference !== undefined && (typeof imageReference !== 'string' || !/^LIB:[0-9a-f-]{36}$/u.test(imageReference))) ||
      (provider === 'openai' ? model !== openaiModel : model !== flux && model !== qwen)) {
    throw new Error('Check the prompt, provider, model, size, count, image reference and seed. OpenAI does not support seed.');
  }
  const [width, height] = String(size).split('x').map(Number);
  const megapixels = width! * height! / 1_000_000;
  const estimatedUsd = model === flux ? (0.03 + Math.max(0, megapixels - 1) * 0.015 + (imageReference ? 0.015 : 0)) * count :
    model === qwen ? (0.0344 + (imageReference ? 0.00275 : 0)) * count :
    (size === '1024x1024' ? 0.034 : 0.05) * count + (imageReference ? 0.03 : 0.005);
  return {
    credential: provider, estimatedUsd,
    label: imageReference ? 'Edit image' : 'Generate images',
    arguments: { provider, model, prompt: prompt.trim(), size, count, seed, imageReference },
  };
}

async function generate(args: Record<string, unknown>, requestSignal: AbortSignal) {
  const { arguments: { provider, model, prompt, size, count, seed, imageReference } } = quote(args);
  const { directory, headers } = actionContext();
  const signal = AbortSignal.any([requestSignal, AbortSignal.timeout(170_000)]);
  const source = imageReference ? await readFile(path.join(directory, 'input-image')) : undefined;
  const mime = process.env['DIFM_PLUGIN_INPUT_MIME'];
  const fields = { model, prompt, size, n: count };
  let response: Response;
  if (source) {
    const body = new FormData();
    const endpoint = provider === 'openai' ? 'https://api.openai.com/v1/images/edits' : 'https://api.deepinfra.com/v1/images/edits';
    const options = provider === 'openai' ? { quality: 'medium' } : { seed, response_format: 'b64_json' };
    for (const [key, value] of Object.entries({ ...fields, ...options })) if (value !== undefined) body.set(key, String(value));
    body.set('image', new Blob([source], { type: mime }), 'reference.' + mime?.split('/')[1]);
    response = await checkedFetch(endpoint, { method: 'POST', headers, body, signal });
  } else {
    const base = provider === 'openai' ? 'https://api.openai.com/v1' : 'https://api.deepinfra.com/v1/openai';
    const settings = provider === 'openai' ? { quality: 'medium' } : { seed, response_format: 'b64_json' };
    response = await checkedFetch(base + '/images/generations', { method: 'POST',
      headers: { ...headers, 'Content-Type': 'application/json' }, signal, body: JSON.stringify({ ...fields, ...settings }) });
  }
  const { data } = await readJson(response, 90 * 1024 * 1024);
  if (!Array.isArray(data) || data.length !== count) throw new Error('The provider returned a different number of images than requested.');
  const assets = [];
  for (const [index, image] of data.entries()) {
    const temporary = path.join(directory, `image-${index + 1}`);
    let extension: string;
    if (typeof image?.b64_json === 'string') {
      const bytes = Buffer.from(image.b64_json, 'base64');
      if (bytes.length < 12 || bytes.length > maxImage) throw new Error('The provider returned invalid image data.');
      extension = imageExtension(bytes);
      await writeFile(temporary, bytes, { flag: 'wx', mode: 0o600 });
    } else {
      const url = typeof image?.url === 'string' ? URL.parse(image.url) : null;
      if (!url || url.protocol !== 'https:' || url.port || url.username || url.password ||
          !['api.deepinfra.com', 'images.deepinfra.com', 'shared.deepinfra.com', 'cdn.deepinfra.com'].includes(url.hostname)) {
        throw new Error('The provider returned an unsupported image download address.');
      }
      const download = await checkedFetch(url.href, { signal });
      await saveResponse(download, temporary, maxImage, signal);
      extension = imageExtension(await readFile(temporary));
    }
    assets.push({ file: path.basename(temporary), name: `Generated image ${index + 1}.${extension}`, kind: 'image' });
  }
  return { assets };
}

function imageExtension(bytes: Buffer) {
  if (bytes.subarray(0, 8).equals(Buffer.from('89504e470d0a1a0a', 'hex'))) return 'png';
  if (bytes.subarray(0, 3).equals(Buffer.from('ffd8ff', 'hex'))) return 'jpg';
  if (bytes.toString('ascii', 0, 4) === 'RIFF' && bytes.toString('ascii', 8, 12) === 'WEBP') return 'webp';
  throw new Error('The provider returned an unsupported image format.');
}

serve({
  'image.quote': { description: 'Estimate the cost of an image request.', inputSchema: parameters, run: quote },
  'image.generate': { description: 'Generate images after host approval.', inputSchema: parameters, run: generate },
});
