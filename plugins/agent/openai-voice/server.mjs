import { AUDIO_MODELS_BY_KIND } from '@jini-ai/integrations/media-providers/catalog';
import { createOpenAITranscriptionProvider } from '@jini-ai/voice/providers/openai';
import { serve } from './rpc.mjs';

const api = 'https://api.openai.com/v1/audio';
const failures = {
  offline: 'The audio service could not be reached.',
  response: 'The audio service returned an invalid response.',
  format: 'The audio service returned unreadable data.',
};
const byteLimit = 2 * 1024 * 1024;
const formats = new Map([
  ['audio/webm', 'webm'], ['audio/ogg', 'ogg'], ['audio/mp4', 'm4a'], ['audio/mpeg', 'mp3'],
  ['audio/wav', 'wav'], ['audio/flac', 'flac'],
]);

function token() {
  const credential = process.env.DIFM_PLUGIN_API_KEY;
  if (!credential || !/^[!-~]+$/u.test(credential)) throw new Error('Set an OpenAI API key in the vault.');
  return credential;
}

async function audioFetch(url, options) {
  try { return await fetch(url, options); } catch (error) {
    if (options.signal.aborted) options.signal.throwIfAborted();
    if (error instanceof Error) throw new Error(failures.offline);
    throw new Error(failures.response);
  }
}

async function request({ path, body, signal, json }) {
  const credential = token();
  const response = await audioFetch(new URL(path, api + '/'), {
    method: body ? 'POST' : 'GET', redirect: 'error', body,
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

async function readJson(body) {
  const bytes = await readBytes({ body, limit: 160_000 });
  try { return JSON.parse(bytes.toString('utf8')); } catch (error) {
    if (error instanceof SyntaxError) throw new Error(failures.format);
    throw error;
  }
}

// Jini's chat listing deliberately excludes audio. Read this key's audio
// choices from the same provider and prefer its published speech capabilities.
async function audioModel(kind, signal) {
  const body = await request({ path: '../models', signal });
  const { data } = await readJson(body);
  const ids = Array.isArray(data) ? data.map((item) => item?.id).filter((id) => typeof id === 'string') : [];
  // The shared catalog currently covers speech but not transcription. Break fallback ties by ID.
  const preferred = AUDIO_MODELS_BY_KIND[kind]?.find(({ provider, id }) => provider === 'openai' && ids.includes(id));
  const pattern = kind === 'speech' ? /(?:^|-)tts(?:-|$)/u : /(?:^|-)transcribe$/u;
  const model = preferred?.id ?? ids.filter((id) => pattern.test(id)).sort()[0];
  if (!model) throw new Error('No compatible audio model was listed for this key.');
  return model;
}

// The published transcription adapter does not accept Ogg or FLAC.
async function extendedRecording({ data, mime, extension, model, signal }) {
  const form = new FormData();
  form.set('model', model);
  form.set('file', new Blob([data], { type: mime }), `clip.${extension}`);
  return readJson(await request({ path: 'transcriptions', body: form, signal }));
}

function recording(audio) {
  const extension = formats.get(audio?.mime);
  if (!extension || typeof audio.base64 !== 'string' || audio.base64.length > Math.ceil(byteLimit / 3) * 4) {
    throw new Error('Unsupported recording format or size.');
  }
  const data = Buffer.from(audio.base64, 'base64');
  if (!data.length || data.length > byteLimit) throw new Error('Invalid recording.');
  return { data, extension };
}

async function transcribe({ audio }, signal) {
  const { data, extension } = recording(audio);
  const model = await audioModel('transcription', signal);
  const { text } = extension === 'ogg' || extension === 'flac'
    ? await extendedRecording({ data, mime: audio.mime, extension, model, signal })
    : await createOpenAITranscriptionProvider({ model, resolveToken: async () => token(), fetch: audioFetch })
      .transcribe({ bytes: data, mimeType: audio.mime, signal: AbortSignal.any([signal, AbortSignal.timeout(20_000)]) });
  if (typeof text !== 'string' || !text.trim()) throw new Error('No speech was detected.');
  return { text };
}

async function synthesize({ text, voice, speed }, signal) {
  if (typeof text !== 'string' || !text.trim() || text.length > 3000 || typeof voice !== 'string' ||
      !Number.isFinite(speed) || speed < 0.5 || speed > 2) throw new Error('Invalid speech settings.');
  const requestBody = JSON.stringify({
    input: text, model: await audioModel('speech', signal), voice: voice || 'coral', speed, response_format: 'mp3',
  });
  const body = await request({ path: 'speech', body: requestBody, json: true, signal });
  const base64 = (await readBytes({ body, limit: byteLimit })).toString('base64');
  return { mime: 'audio/mpeg', chunks: base64.match(/.{1,32768}/gu) ?? [] };
}

const schema = (properties) => ({ type: 'object', properties, required: Object.keys(properties), additionalProperties: false });
serve({
  audio_transcribe: { inputSchema: schema({ audio: { type: 'object' } }), run: transcribe },
  audio_synthesize: { inputSchema: schema({ text: { type: 'string' }, voice: { type: 'string' }, speed: { type: 'number' } }), run: synthesize },
});
