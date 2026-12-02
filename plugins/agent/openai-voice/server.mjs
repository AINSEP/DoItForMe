import { serve } from './rpc.mjs';

const api = 'https://api.openai.com/v1/audio';
const byteLimit = 2 * 1024 * 1024;
const formats = new Map([
  ['audio/webm', 'webm'], ['audio/ogg', 'ogg'], ['audio/mp4', 'm4a'], ['audio/mpeg', 'mp3'],
  ['audio/wav', 'wav'], ['audio/flac', 'flac'],
]);

async function request({ path, body, signal, json }) {
  const credential = process.env.DIFM_PLUGIN_API_KEY;
  if (!credential || !/^\S+$/u.test(credential)) throw new Error('Set an OpenAI API key in the vault.');
  const response = await fetch(api + path, {
    method: 'POST', redirect: 'error', body,
    headers: { Authorization: `Bearer ${credential}`, ...(json ? { 'Content-Type': 'application/json' } : {}) },
    signal: AbortSignal.any([signal, AbortSignal.timeout(20_000)]),
  });
  if (!response.ok || !response.body) {
    await response.body?.cancel();
    throw new Error('OpenAI rejected the audio request.');
  }
  return response.body;
}

async function readBytes({ body, limit }) {
  const reader = body.getReader();
  const chunks = [];
  let size = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) return Buffer.concat(chunks);
      size += value.byteLength;
      if (size > limit) throw new Error('The audio response exceeded its size limit.');
      chunks.push(value);
    }
  } finally { await reader.cancel().catch(() => {}); }
}

async function transcribe({ audio }, signal) {
  const extension = formats.get(audio?.mime);
  if (!extension || typeof audio.base64 !== 'string' || audio.base64.length > Math.ceil(byteLimit / 3) * 4) {
    throw new Error('Unsupported recording format or size.');
  }
  const data = Buffer.from(audio.base64, 'base64');
  if (!data.length || data.length > byteLimit) throw new Error('Invalid recording.');
  const form = new FormData();
  form.set('model', 'gpt-4o-mini-transcribe');
  form.set('file', new Blob([data], { type: audio.mime }), `clip.${extension}`);
  const body = await request({ path: '/transcriptions', body: form, signal });
  const { text } = JSON.parse((await readBytes({ body, limit: 160_000 })).toString('utf8'));
  if (typeof text !== 'string' || !text.trim()) throw new Error('No speech was detected.');
  return { text };
}

async function synthesize({ text, voice, speed }, signal) {
  if (typeof text !== 'string' || !text.trim() || text.length > 3000 || typeof voice !== 'string' ||
      !Number.isFinite(speed) || speed < 0.5 || speed > 2) throw new Error('Invalid speech settings.');
  const requestBody = JSON.stringify({
    input: text, model: 'gpt-4o-mini-tts', voice: voice || 'coral', speed, response_format: 'mp3',
  });
  const body = await request({ path: '/speech', body: requestBody, json: true, signal });
  const base64 = (await readBytes({ body, limit: byteLimit })).toString('base64');
  return { mime: 'audio/mpeg', chunks: base64.match(/.{1,32768}/gu) ?? [] };
}

const schema = (properties) => ({ type: 'object', properties, required: Object.keys(properties), additionalProperties: false });
serve({
  audio_transcribe: { inputSchema: schema({ audio: { type: 'object' } }), run: transcribe },
  audio_synthesize: { inputSchema: schema({ text: { type: 'string' }, voice: { type: 'string' }, speed: { type: 'number' } }), run: synthesize },
});
