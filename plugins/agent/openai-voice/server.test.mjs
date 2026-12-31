import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { createInterface } from 'node:readline';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

function mockProvider() {
  let reverse = false;
  async function transcript(body) {
    const file = body.get('file');
    const expected = { 'audio/ogg': 'clip.ogg', 'audio/flac': 'clip.flac', 'audio/webm': 'recording.webm' }[file?.type];
    if (!expected || file.name !== expected || body.get('model') !== 'fixture-transcribe') {
      throw new Error('Unexpected recording form.');
    }
    if (await file.text() === 'silent fixture') return Response.json({ text: ' ' });
    return Response.json({ text: 'Fixture transcript' });
  }

  async function speech(body, signal) {
    const settings = JSON.parse(body);
    if (settings.input === 'Unavailable fixture') return new Response('private provider detail', { status: 503 });
    if (settings.input === 'Oversized fixture') return new Response(new Uint8Array(2 * 1024 * 1024 + 1));
    if (settings.input === 'Cancel fixture') {
      signal.throwIfAborted();
      return new Promise((_, reject) => signal.addEventListener('abort', () => reject(signal.reason), { once: true }));
    }
    if (settings.model !== 'fixture-tts' || settings.voice !== 'coral' || settings.speed !== 1.5 || settings.response_format !== 'mp3') {
      throw new Error('Unexpected speech settings.');
    }
    return new Response(new Uint8Array(32_000).fill(31));
  }

  globalThis.fetch = (url, { body, headers, method, redirect, signal }) => {
    if (String(url) === 'https://api.openai.com/v1/models' && method === 'GET' && redirect === 'error' &&
        headers.Authorization === 'Bearer fixture-key') {
      const data = [{ id: 'fixture-chat' }, { id: 'fixture-tts' }, { id: 'fixture-transcribe' }, { id: 'other-transcribe' }];
      reverse = !reverse;
      return Response.json({ data: reverse ? data.reverse() : data });
    }
    if (headers.Authorization !== 'Bearer fixture-key' || method !== 'POST' || redirect !== 'error') {
      throw new Error('Unexpected request options.');
    }
    const path = new URL(url).pathname;
    if (path === '/v1/audio/transcriptions') return transcript(body);
    if (path === '/v1/audio/speech') return speech(body, signal);
    throw new Error('Unexpected audio request.');
  };
}

async function withServer(t, work, credential = 'fixture-key') {
  const preload = 'data:text/javascript,' + encodeURIComponent('(' + mockProvider.toString() + ')()');
  const server = fileURLToPath(new URL('./server.mjs', import.meta.url));
  const child = spawn(process.execPath, ['--import', preload, server], {
    env: { ...process.env, DIFM_PLUGIN_API_KEY: credential }, stdio: ['pipe', 'pipe', 'inherit'],
  });
  t.after(() => { if (child.exitCode === null && child.signalCode === null) child.kill(); });
  const closed = once(child, 'close');
  const lines = createInterface({ input: child.stdout });
  let next = 0;
  const send = (payload) => child.stdin.write(JSON.stringify({ jsonrpc: '2.0', ...payload }) + '\n');
  const request = async (method, params, cancel = false) => {
    const id = ++next;
    const reply = once(lines, 'line');
    send({ id, method, params });
    if (cancel) send({ method: 'notifications/cancelled', params: { requestId: id } });
    const [line] = await Promise.race([reply, closed.then(([code]) => { throw new Error('Voice server exited: ' + code); })]);
    const message = JSON.parse(line);
    assert.equal(message.id, id);
    return message;
  };
  const call = async (name, args, cancel) => (await request('tools/call', { name, arguments: args }, cancel)).result;
  try {
    await work({ request, call });
  } finally {
    child.stdin.end();
    await closed;
    lines.close();
  }
}

function recording(mime, text = 'fixture speech') {
  return { audio: { mime, base64: Buffer.from(text).toString('base64') } };
}

test('voice server keeps its registered tools and transcribes Ogg and FLAC recordings', async (t) => {
  await withServer(t, async ({ request, call }) => {
    const initialized = await request('initialize', { protocolVersion: '2025-06-18' });
    assert.equal(initialized.result.protocolVersion, '2025-06-18');
    assert.deepEqual((await request('ping')).result, {});
    const listed = await request('tools/list');
    assert.deepEqual(listed.result.tools.map(({ name }) => name), ['audio_transcribe', 'audio_synthesize']);
    for (const type of ['audio/ogg', 'audio/flac', 'audio/webm']) {
      const result = await call('audio_transcribe', recording(type));
      assert.deepEqual(result.structuredContent, { text: 'Fixture transcript' });
    }
    assert.equal((await request('tools/call', { name: 'unknown' })).error.code, -32601);
  });
});

test('synthesis preserves speed, encoded audio and chunk boundaries', async (t) => {
  await withServer(t, async ({ call }) => {
    const result = await call('audio_synthesize', { text: 'Voice fixture', voice: '', speed: 1.5 });
    assert.equal(result.structuredContent.mime, 'audio/mpeg');
    const { chunks } = result.structuredContent;
    assert.deepEqual(chunks.map((chunk) => chunk.length), [32_768, 9_900]);
    assert.deepEqual(Buffer.from(chunks.join(''), 'base64'), Buffer.alloc(32_000, 31));
  });
});

test('the server reports invalid recordings, silence and missing credentials without provider detail', async (t) => {
  await withServer(t, async ({ call }) => {
    const badType = await call('audio_transcribe', recording('video/webm'));
    assert.equal(badType.isError, true);
    assert.match(badType.content[0].text, /Unsupported recording format/u);
    const empty = await call('audio_transcribe', recording('audio/ogg', ''));
    assert.equal(empty.isError, true);
    assert.match(empty.content[0].text, /Invalid recording/u);
    const silent = await call('audio_transcribe', recording('audio/flac', 'silent fixture'));
    assert.equal(silent.isError, true);
    assert.match(silent.content[0].text, /No speech was detected/u);
  });
  await withServer(t, async ({ call }) => {
    const missing = await call('audio_transcribe', recording('audio/ogg'));
    assert.equal(missing.isError, true);
    assert.match(missing.content[0].text, /key in the vault/u);
  }, '');
});

test('provider errors, oversized replies and cancellation do not return partial audio', async (t) => {
  await withServer(t, async ({ call }) => {
    const settings = { voice: '', speed: 1.5 };
    const badSpeed = await call('audio_synthesize', { ...settings, text: 'Voice fixture', speed: 2.5 });
    assert.equal(badSpeed.isError, true);
    assert.match(badSpeed.content[0].text, /Invalid speech settings/u);
    for (const [text, reason, cancel] of [
      ['Unavailable fixture', /^.+ rejected the audio request\.$/u, false],
      ['Oversized fixture', /exceeded its size limit/u, false],
      ['Cancel fixture', /aborted/iu, true],
    ]) {
      const result = await call('audio_synthesize', { ...settings, text }, cancel);
      assert.equal(result.isError, true);
      assert.equal(result.structuredContent, undefined);
      assert.match(result.content[0].text, reason);
    }
    const recovered = await call('audio_synthesize', { ...settings, text: 'Voice fixture' });
    assert.equal(recovered.structuredContent.mime, 'audio/mpeg');
  });
});
