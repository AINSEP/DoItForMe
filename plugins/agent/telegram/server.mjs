import { serve } from './rpc.mjs';
import { createTelegramAdapter } from './telegram.mjs';

const channel = createTelegramAdapter({ fetch, timeout: ({ ms }) => AbortSignal.timeout(ms) });
const args = {
  type: 'object', properties: { credential: { type: 'string' }, cursor: { type: 'integer' },
    mediaId: { type: 'string' }, peer: { type: 'object' }, text: { type: 'string' }, requestReply: { type: 'boolean' } },
  required: ['credential'],
};
serve({
  channel_inspect: { inputSchema: args, run: (input, signal) => channel.inspect({ ...input, signal }) },
  channel_receive: { inputSchema: args, run: async (input, signal) => ({ updates: await channel.poll({ ...input, signal }) }) },
  channel_attach: { inputSchema: { ...args, properties: { ...args.properties, attachment: { type: 'object' } },
    required: ['credential', 'peer', 'attachment'] }, run: (input, signal) => channel.attach({ ...input, signal }) },
  channel_audio: { inputSchema: { ...args, required: ['credential', 'mediaId'] }, run: (input, signal) => channel.loadAudio({ ...input, signal }) },
  channel_deliver: { inputSchema: args, run: (input, signal) => channel.send({ ...input, signal }) },
});
