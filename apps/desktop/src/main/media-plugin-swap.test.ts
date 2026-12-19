import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import { createInterface } from 'node:readline';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { findMediaModel } from '@jini-ai/integrations/media-providers/catalog';
import { deepInfraImages } from '../../../../plugins/agent/image-gen/media.mts';

const flux = 'black-forest-labs/FLUX-2-pro';
const qwen = 'Qwen/Qwen-Image-3.0-Pro';
const png = Buffer.from('89504e470d0a1a0a00000000', 'hex');
const webp = Buffer.from('524946460000000057454250', 'hex');
const request = { model: flux, prompt: 'A lighthouse', size: '1536x1024', count: 2, seed: 0,
  apiKey: 'test-key', signal: new AbortController().signal };

test('DeepInfra keeps the saved model IDs, bearer key, size, seed and batch formats', async () => {
  assert.equal(findMediaModel({ id: flux })?.provider, 'deepinfra');
  assert.equal(findMediaModel({ id: qwen })?.provider, 'deepinfra');
  assert.equal(findMediaModel({ id: 'gpt-image-1.5' })?.provider, 'openai');
  const images = await deepInfraImages(request, async ({ url }, options) => {
    assert.equal(url, 'https://api.deepinfra.com/v1/openai/images/generations');
    assert.equal(new Headers(options?.headers).get('authorization'), 'Bearer test-key');
    assert.deepEqual(JSON.parse(String(options?.body)),
      { model: flux, prompt: request.prompt, size: request.size, n: 2, seed: 0, response_format: 'b64_json' });
    return Response.json({ data: [png, webp].map((bytes) => ({ b64_json: bytes.toString('base64') })) });
  });
  assert.deepEqual(images, [{ bytes: png, suggestedExt: '.png' }, { bytes: webp, suggestedExt: '.webp' }]);
});

test('DeepInfra edits use the native endpoint and send the staged reference', async () => {
  await deepInfraImages({ ...request, model: qwen, count: 1, seed: undefined, source: png, mime: 'image/png' },
    async ({ url }, options) => {
      assert.equal(url, 'https://api.deepinfra.com/v1/images/edits');
      const fields = await new Response(Buffer.from(options?.body as Uint8Array), { headers: options?.headers }).formData();
      assert.equal(fields.get('model'), qwen);
      assert.equal(fields.get('response_format'), 'b64_json');
      assert.equal(fields.has('seed'), false);
      const input = fields.get('image');
      assert.ok(input instanceof File);
      assert.equal(input.name, 'reference.png');
      assert.equal(input.type, 'image/png');
      assert.deepEqual(Buffer.from(await input.arrayBuffer()), png);
      return Response.json({ data: [{ b64_json: png.toString('base64') }] });
    });
});

test('DeepInfra refuses incomplete batches, external asset hosts and aborted requests', async () => {
  const failure = /Check provider history before submitting again/u;
  await assert.rejects(deepInfraImages(request, async () => Response.json({ data: [{ b64_json: png.toString('base64') }] })), failure);
  const count = { ...request, count: 1 };
  let requests = 0;
  await assert.rejects(deepInfraImages(count, async () => {
    requests += 1;
    return Response.json({ data: [{ url: 'https://example.com/image.png' }] });
  }), failure);
  assert.equal(requests, 1);
  await assert.rejects(deepInfraImages({ ...count, signal: AbortSignal.abort() }, async () => {
    requests += 1;
    throw new Error('Unexpected vendor request');
  }), failure);
  assert.equal(requests, 1);
});

test('Higgsfield keeps the desktop ID, OAuth proxy and saved skill path', async () => {
  const manifestUrl = import.meta.resolve('@jini-ai/agent-plugins/higgsfield-media');
  const manifest = JSON.parse(await readFile(fileURLToPath(manifestUrl), 'utf8'));
  const declarations = manifest.extensions.difm;
  assert.equal(manifest.name, 'higgsfield-media');
  assert.equal(declarations.enabledByDefault, true);
  assert.equal(declarations.oauth.higgsfield.proxyServer, 'local-proxy');
  assert.deepEqual(declarations.oauth.higgsfield.readTools,
    ['models_explore', 'job_status', 'jobs_wait', 'show_generations', 'show_generation_by_ids']);
  const skill = await readFile(new URL('skills/generate-media/SKILL.md', manifestUrl), 'utf8');
  assert.match(skill, /integration\.listTools/u);
  assert.match(skill, /integration\.call/u);
});

test('Higgsfield local proxy requests sign-in for a missing credential without calling upstream', { timeout: 5_000 }, async (t) => {
  const entry = fileURLToPath(import.meta.resolve('@jini-ai/agent-plugins/higgsfield-media/server.mjs'));
  const child = spawn(process.execPath, [entry], { stdio: ['pipe', 'pipe', 'inherit'] });
  t.after(() => { child.kill(); });
  const lines = createInterface({ input: child.stdout });
  const frames = lines[Symbol.asyncIterator]();
  child.stdin.write(JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'initialize',
    params: { protocolVersion: '2025-06-18' } }) + '\n');
  const initialized = JSON.parse((await frames.next()).value ?? 'null');
  assert.equal(initialized?.result?.serverInfo?.name, 'higgsfield-media');
  child.stdin.write(JSON.stringify({ jsonrpc: '2.0', id: 2, method: 'tools/call',
    params: { name: 'proxy_list', arguments: {} } }) + '\n');
  const called = JSON.parse((await frames.next()).value ?? 'null');
  assert.equal(called?.id, 2);
  assert.deepEqual(called?.result?.structuredContent, { signInRequired: true });
});
