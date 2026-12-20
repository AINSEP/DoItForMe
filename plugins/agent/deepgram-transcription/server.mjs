import { createInterface } from 'node:readline';
import { transcribe } from './provider.mjs';

const tool = {
  name: 'transcription.transcribe',
  description: 'Transcribe a host-authorized audio or video recording from the Library using Deepgram Nova-3 with speaker diarization.\nUse when: turning a voice memo, meeting recording, or video audio track into timestamped, speaker-labeled transcript segments.\nDon\'t use when: reading an existing text document or PDF — use file or PDF reading tools instead.\nArguments: file (absolute path to the authorized Library blob), name (recording filename), mime (audio/* or video/* MIME type; audio/x-m4a and audio/x-wav are normalized), and size (exact integer byte size, 1 to 104,857,600 bytes / 100 MiB).\nReturns: Text confirmation plus structuredContent {segments: [{startMs, endMs, text}]} with millisecond timestamps and "Speaker N: " prefixes when speaker diarization is present.\nSide effects: Uploads the recording to https://api.deepgram.com/v1/listen using DIFM_PLUGIN_API_KEY; does not modify the local Library file.\nFails when: Returns MCP isError: true if file/mime/size is invalid or exceeds 100 MiB, DIFM_PLUGIN_API_KEY is unset, the file is missing or changed size, Deepgram returns HTTP 400/401/403/413/415/422/429 or an unreadable/oversized (>16 MiB) response, or the request times out (165s) or is cancelled; returns JSON-RPC -32601 for unknown method/tool.\nKeywords: transcribe audio, speech to text, voice recording transcript.\nExamples: "Transcribe this meeting recording with speaker labels"; "Turn this audio file into timestamped text."',
  inputSchema: {
    type: 'object', additionalProperties: false, required: ['file', 'name', 'mime', 'size'],
    properties: { file: { type: 'string' }, name: { type: 'string' }, mime: { type: 'string' }, size: { type: 'integer' } },
  },
};

const input = createInterface({ input: process.stdin });
const active = new Map();
const send = (message) => process.stdout.write(JSON.stringify({ jsonrpc: '2.0', ...message }) + '\n');
const reply = (id, result) => send({ id, result });
input.on('close', () => { for (const controller of active.values()) controller.abort(); });
input.on('line', async (line) => {
  let request;
  try { request = JSON.parse(line); } catch { return; }
  const { id, method, params } = request ?? {};
  if (method === 'notifications/cancelled') {
    active.get(params?.requestId)?.abort();
    return;
  }
  if (id === undefined) return;
  if (method === 'initialize') return reply(id, { protocolVersion: params?.protocolVersion,
    capabilities: { tools: {} }, serverInfo: { name: 'deepgram-transcription', version: '1.0.0' } });
  if (method === 'ping') return reply(id, {});
  if (method === 'tools/list') return reply(id, { tools: [tool] });
  if (method !== 'tools/call' || params?.name !== tool.name) {
    return send({ id, error: { code: -32601, message: 'Unknown method or tool.' } });
  }
  const controller = new AbortController();
  active.set(id, controller);
  try {
    const result = await transcribe(params.arguments ?? {}, controller.signal);
    reply(id, { content: [{ type: 'text', text: 'Transcription finished.' }], structuredContent: result });
  } catch (error) {
    reply(id, { isError: true, content: [{ type: 'text', text: error instanceof Error ? error.message : 'Transcription failed.' }] });
  } finally {
    active.delete(id);
  }
});
