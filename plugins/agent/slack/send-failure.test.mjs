import assert from 'node:assert/strict';
import { test } from 'node:test';
import { deliver as discord } from '../discord/discord.mjs';
import { deliver as signalMessenger } from '../signal/signal.mjs';
import { deliver as whatsapp } from '../whatsapp/whatsapp.mjs';
import { deliver as slack } from './slack.mjs';

// A send with no answer used to be swallowed, so the app recorded nothing. Each channel now throws; the app's
// channel adapter records that and reports the send as uncertain.
const channels = [
  ['Discord', discord, { botToken: 'aaaa.bbbb.cccc', channelIds: ['12345678901234567'] },
    { chatId: '12345678901234567', userId: '12345678901234567' }],
  ['Slack', slack, { appToken: 'xapp-aaaaaaaaaaaaaaaa', botToken: 'xoxb-aaaaaaaaaaaaaaaa', channelIds: ['C0000001'] },
    { chatId: 'C0000001', userId: 'U0000001' }],
  ['Signal', signalMessenger, { baseUrl: 'http://127.0.0.1:1/', number: '+15550000001' },
    { chatId: '+15550000002', userId: '+15550000002' }],
  ['WhatsApp', whatsapp, { phoneNumberId: '1234567890', accessToken: 'a'.repeat(40), appSecret: 'a'.repeat(32),
    verifyToken: 'v'.repeat(40) }, { chatId: '15550000002', userId: '15550000002' }],
];

for (const [name, deliver, config, peer] of channels) {
  test(`${name} throws a send that got no answer, without the cause's text`, async (t) => {
    t.mock.method(globalThis, 'fetch', async () => {
      throw new TypeError('token fake-secret-value for person@example.com: private message body');
    });
    await assert.rejects(deliver({ credential: JSON.stringify(config), peer, text: 'private message body' }, new AbortController().signal),
      { message: `${name} send got no usable answer (TypeError).` });
  });
}
