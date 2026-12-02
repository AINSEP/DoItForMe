import { openAsBlob } from 'node:fs';
import { isAbsolute } from 'node:path';

const endpoint = 'https://api.deepgram.com/v1/listen?model=nova-3&smart_format=true&utterances=true&diarize=true';
const maxUpload = 100 * 1024 * 1024;
const maxResponse = 16 * 1024 * 1024;
const mimeAliases = new Map([['audio/x-m4a', 'audio/mp4'], ['audio/x-wav', 'audio/wav']]);

function validate({ file, mime, size }) {
  if (typeof file !== 'string' || !isAbsolute(file) || typeof mime !== 'string'
    || !/^(audio|video)\/[a-z0-9.+-]+$/u.test(mime) || !Number.isSafeInteger(size) || size < 1 || size > maxUpload) {
    throw new Error('Choose a supported audio or video file up to 100 MiB.');
  }
}

function checkStatus(status) {
  if (status >= 200 && status < 300) return;
  if (status === 401 || status === 403) throw new Error('Deepgram rejected the project API key. Check its access or rotate it in Secrets.');
  if (status === 429) throw new Error('Deepgram is rate limiting requests. Try again later.');
  if (status === 413) throw new Error('Deepgram rejected the recording size. Choose a shorter recording.');
  if (status === 400 || status === 415 || status === 422) throw new Error('Deepgram could not decode this recording. Try a WAV, MP3 or MP4 copy.');
  throw new Error('Deepgram could not complete transcription.');
}

async function decode(response) {
  const chunks = [];
  let total = 0;
  for await (const chunk of response.body ?? []) {
    total += chunk.length;
    if (total > maxResponse) throw new Error('The Deepgram response is too large. Use a shorter recording.');
    chunks.push(chunk);
  }
  try { return JSON.parse(Buffer.concat(chunks).toString('utf8')); }
  catch { throw new Error('Deepgram returned an unreadable transcript.'); }
}

function segmentsFrom({ results }) {
  const channels = results?.channels;
  if (!Array.isArray(channels) || !channels.length) throw new Error('Deepgram returned an unreadable transcript.');
  const utterances = results.utterances;
  if (!Array.isArray(utterances) || !utterances.length) {
    if (channels.some(({ alternatives }) => alternatives?.some(({ transcript }) => transcript?.trim()))) {
      throw new Error('Deepgram returned speech without timestamps.');
    }
    return [];
  }
  return utterances.map(({ start, end, transcript, speaker }) => {
    if (!Number.isFinite(start) || !Number.isFinite(end) || typeof transcript !== 'string' || !transcript.trim()) {
      throw new Error('Deepgram returned an unreadable timestamped utterance.');
    }
    const text = Number.isSafeInteger(speaker) && speaker >= 0 ? `Speaker ${speaker + 1}: ${transcript}` : transcript;
    const startMs = Math.round(start * 1000);
    const endMs = Math.max(startMs + 1, Math.round(end * 1000));
    return { startMs, endMs, text };
  });
}

export async function transcribe(args, signal) {
  validate(args);
  const credential = process.env.DIFM_PLUGIN_API_KEY;
  if (!credential) throw new Error('Connect the Deepgram API key first.');
  const mime = mimeAliases.get(args.mime) ?? args.mime;
  const file = await openAsBlob(args.file, { type: mime }).catch(() => null);
  if (!file || file.size !== args.size) throw new Error('The Library recording is unavailable or has changed.');
  const deadline = AbortSignal.any([signal, AbortSignal.timeout(165_000)]);
  let response;
  try {
    response = await fetch(endpoint, {
      method: 'POST', redirect: 'error', signal: deadline,
      headers: { Authorization: `Token ${credential}`, 'Content-Type': mime },
      body: file,
    });
  } catch {
    throw new Error(deadline.aborted ? 'Deepgram transcription was cancelled or timed out.' : 'Could not reach Deepgram for transcription.');
  }
  if (!response.ok) await response.body?.cancel().catch(() => {});
  checkStatus(response.status);
  try { return { segments: segmentsFrom(await decode(response)) }; }
  catch (error) {
    if (deadline.aborted) throw new Error('Deepgram transcription was cancelled or timed out.');
    if (error instanceof Error && /^(The Deepgram response|Deepgram returned)/u.test(error.message)) throw error;
    throw new Error('Deepgram returned an unreadable transcript.');
  }
}
