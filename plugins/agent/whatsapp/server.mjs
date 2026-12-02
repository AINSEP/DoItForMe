import { serve } from './rpc.mjs';
import { inspect, deliver, attach } from './whatsapp.mjs';
import { loadAudio } from './audio.mjs';
import { webhook } from './webhook.mjs';

const credential = { type: 'string' };
const args = (properties = {}, required = []) => ({
  type: 'object', properties: { credential, ...properties }, required: ['credential', ...required],
});
serve({
  channel_inspect: { inputSchema: args(), run: inspect },
  channel_webhook: { inputSchema: args({ request: { type: 'object' } }, ['request']), run: webhook },
  channel_attach: { inputSchema: args({ peer: { type: 'object' }, attachment: { type: 'object' } }, ['peer', 'attachment']), run: attach },
  channel_audio: { inputSchema: args({ mediaId: { type: 'string' } }, ['mediaId']), run: loadAudio },
  channel_deliver: { inputSchema: args({ peer: { type: 'object' }, text: { type: 'string' },
    requestReply: { type: 'boolean' } }, ['peer', 'text']), run: deliver },
});
