import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import test from 'node:test';
import { assertSendRules, savedChannel, standInServer, until } from './channel-saved-account.fixture.ts';

const credential = JSON.stringify({ phoneNumberId: '1234567890', accessToken: 'a'.repeat(40), appSecret: 'b'.repeat(32), verifyToken: 'v'.repeat(40) });
const peer = { chatId: '15550000002', userId: '15550000002' };
const signal = () => AbortSignal.timeout(15_000);

function signed(messages: unknown[]) {
  const body = Buffer.from(JSON.stringify({ object: 'whatsapp_business_account', entry: [{ changes: [{ field: 'messages',
    value: { messaging_product: 'whatsapp', metadata: { phone_number_id: '1234567890' }, messages } }] }] }));
  return { body, signature: `sha256=${createHmac('sha256', 'b'.repeat(32)).update(body).digest('hex')}` };
}

test('a saved WhatsApp number keeps its pairing, webhook, files and voice notes, and only its paired user reaches the assistant', async (t) => {
  const voice = Buffer.alloc(512 * 1024, 7);
  const server = await standInServer(t, ({ url, body }) => {
    if (body.includes('lost-answer')) return;
    if (url.endsWith('/media')) return { id: '555' };
    if (url.endsWith('/messages')) return { messaging_product: 'whatsapp', messages: [{ id: `wamid.sent${Date.now()}` }] };
    if (url.startsWith('/v27.0/777')) {
      return { id: '777', mime_type: 'audio/ogg; codecs=opus', file_size: voice.length,
        url: 'https://lookaside.fbsbx.com/whatsapp_business/attachments/?mid=777' };
    }
    if (url.startsWith('/whatsapp_business/attachments/')) return voice;
    return { id: '1234567890', display_phone_number: '+1 555 000 0001' };
  });
  const saved = { id: 'whatsapp', published: import.meta.resolve('@jini-ai/agent-plugins/whatsapp'),
    manifest: new URL('../../../../../../plugins/agent/whatsapp/plugin.json', import.meta.url), binding: 'https://graph.facebook.com', account: { id: '1234567890', label: '+1 555 000 0001' },
    credential, peer, standIn: server.origin };
  const channel = await savedChannel(t, saved);
  assert.deepEqual([channel.status().connected, channel.status().paired], [true, true]);
  const { adapter } = channel;
  assert.deepEqual(await adapter.inspect({ credential, signal: signal() }), saved.account);
  assert.deepEqual(await adapter.webhook!({ credential, signal: signal(),
    request: { method: 'GET', query: `?hub.mode=subscribe&hub.challenge=42&hub.verify_token=${'v'.repeat(40)}` } }), { status: 200, body: '42' });

  const at = String(Math.floor(Date.now() / 1000));
  const message = (id: string, from: string, text: string) => ({ id: `wamid.${id}`, from, timestamp: at, type: 'text', text: { body: text } });
  const post = async (messages: unknown[], signature?: string) => {
    const event = signed(messages);
    return channel.dispatch()({ url: new URL('http://127.0.0.1/messaging/whatsapp'), method: 'POST',
      header: () => signature ?? event.signature, readBody: async () => event.body, signal: signal() });
  };
  assert.equal((await post([message('forged', peer.userId, 'forged')], `sha256=${'0'.repeat(64)}`)).status, 403);
  assert.equal((await post([message('stranger', '15550000009', 'from a stranger'), message('ask', peer.userId, 'What is due today?')])).status, 200);
  await until(() => channel.delivered.length > 0);
  assert.deepEqual(channel.delivered.map(({ text }) => text), ['What is due today?']);

  const posts = () => server.seen.filter(({ url }) => url.endsWith('/messages'));
  assert.equal((await channel.delivered[0]!.reply!('Nothing is due.')).kind, 'delivered');
  assert.equal(posts()[0]!.approval, 'channel_deliver');
  await assertSendRules(channel, saved, () => posts().length);

  const attachment = { name: 'a.csv', mime: 'text/csv' as const, base64: Buffer.from('a,b').toString('base64') };
  assert.deepEqual(await adapter.attach!({ credential, peer, attachment, signal: signal() }), { kind: 'permanent-failure' });
  assert.equal(server.seen.some(({ url }) => url.endsWith('/media')), false);
  const grant = adapter.admit!({ peer, attachment });
  assert.equal((await adapter.attach!({ credential, peer, attachment, grant, signal: signal() })).kind, 'delivered');
  const clip = await adapter.loadAudio({ mediaId: '777', credential, signal: signal() });
  assert.deepEqual([clip.mime, Buffer.from(clip.base64, 'base64').equals(voice)], ['audio/ogg', true]);
  // Only the send processes ever carried an approval.
  assert.deepEqual([...new Set(server.seen.filter(({ url }) => !/\/(messages|media)$/u.test(url)).map(({ approval }) => approval))], ['']);
});
