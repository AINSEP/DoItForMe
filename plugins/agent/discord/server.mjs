import { serve } from './rpc.mjs';
import { inspect, receive, deliver, close } from './discord.mjs';

const args = (properties = {}, required = []) => ({
  type: 'object', properties: { credential: { type: 'string' }, ...properties }, required: ['credential', ...required],
});

serve({
  channel_inspect: { inputSchema: args(), run: inspect },
  channel_receive: { inputSchema: args({ cursor: { type: 'integer' } }), run: receive },
  channel_deliver: { inputSchema: args({ peer: { type: 'object' }, text: { type: 'string' },
    requestReply: { type: 'boolean' }, context: { type: 'string' } }, ['peer', 'text']), run: deliver },
}, close);
