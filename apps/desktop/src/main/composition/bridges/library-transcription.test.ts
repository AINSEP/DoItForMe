// The Library upload through Jini's Deepgram provider, with a stand-in transport and a made-up key.
import assert from 'node:assert/strict';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test, { type TestContext } from 'node:test';
import { transcribeRecording, whileValid } from './library-transcription.ts';

async function recording(t: TestContext) {
  const root = await mkdtemp(path.join(tmpdir(), 'difm-recording-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const file = path.join(root, 'blob');
  await writeFile(file, 'made-up audio');
  return { path: file, item: { id: 'item', mime: 'audio/x-m4a', size: 13 }, credential: 'made-up-key', signal: new AbortController().signal };
}

test('the approved bytes reach Deepgram once and speakers come back as timed segments', async (t) => {
  const input = await recording(t);
  const sent: unknown[] = [];
  const result = await transcribeRecording({ ...input, fetch: async (url, init) => {
    const headers = new Headers(init!.headers);
    sent.push([new URL(String(url)).origin, init!.redirect, headers.get('authorization'), headers.get('content-type'), await (init!.body as Blob).text()]);
    return Response.json({ results: { channels: [{}], utterances: [{ start: 1, end: 2.5, transcript: 'Hello', speaker: 0 }] } });
  } });
  assert.deepEqual(result, { segments: [{ startMs: 1000, endMs: 2500, text: 'Speaker 1: Hello' }] });
  assert.deepEqual(sent, [['https://api.deepgram.com', 'error', 'Token made-up-key', 'audio/mp4', 'made-up audio']]);
});

test('a changed recording is never uploaded, and failures name neither the key nor the provider reply', async (t) => {
  const input = await recording(t);
  let calls = 0;
  await assert.rejects(transcribeRecording({ ...input, item: { ...input.item, size: 12 }, fetch: async () => { calls++; return Response.json({}); } }),
    { message: 'The Library recording is unavailable or has changed.' });
  assert.equal(calls, 0);
  await assert.rejects(transcribeRecording({ ...input, fetch: async () => new Response('secret reply', { status: 401 }) }),
    { message: 'The transcription service rejected the connection token.' });
  await assert.rejects(transcribeRecording({ ...input, fetch: async () => { throw new TypeError('made-up-key'); } }),
    { message: 'Could not reach the transcription service.' });
});

test('turning the plugin off cuts an upload that is still on its way', async (t) => {
  const input = await recording(t);
  let enabled = true;
  const validate = () => { if (!enabled) throw new Error('Enable the plugin.'); };
  const upload = whileValid({ signal: input.signal, validate }, (signal) => transcribeRecording({ ...input, signal,
    fetch: (_url, init) => new Promise((_resolve, reject) => {
      init!.signal!.addEventListener('abort', () => reject(new Error('aborted')), { once: true });
      enabled = false;
    }) }));
  await assert.rejects(upload, { message: 'The transcription was cancelled or timed out.' });
});
