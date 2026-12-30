import assert from 'node:assert/strict';
import test from 'node:test';
import { assertSendRules, savedChannel, standInServer, until } from './channel-saved-account.fixture.ts';

const number = '+15550000001';
const peer = { chatId: '+15550000002', userId: '+15550000002' };

test('a saved Signal account keeps its pairing and cursor, and only its paired user reaches the assistant', async (t) => {
  const at = Date.now();
  const message = (source: string, text: string, timestamp: number) => ({ envelope: { sourceNumber: source, dataMessage: { message: text, timestamp } } });
  let delivered = false;
  // The bridge itself is the user's own loopback server, so no vendor call needs redirecting.
  const server = await standInServer(t, ({ url, body }) => {
    if (url === '/v1/about') return { mode: 'normal' };
    if (url === '/v1/accounts') return [{ number }];
    if (url.startsWith('/v1/receive/')) {
      if (delivered) return [];
      delivered = true;
      return [message('+15550000009', 'from a stranger', at), message(peer.userId, 'What is due today?', at + 1)];
    }
    if (body.includes('lost-answer')) return;
    return { timestamp: String(Date.now()) };
  });
  const credential = JSON.stringify({ baseUrl: server.origin, number });
  const saved = { id: 'signal', published: import.meta.resolve('@jini-ai/agent-plugins/signal'),
    manifest: new URL('../../../../../../plugins/agent/signal/plugin.json', import.meta.url), binding: 'https://signal.org', account: { id: number, label: number }, credential, peer, cursor: at + 3_600_000 };
  const channel = await savedChannel(t, saved);
  await until(() => channel.delivered.length > 0 && channel.cursor() > saved.cursor);

  assert.deepEqual(channel.delivered.map(({ text }) => text), ['What is due today?']);
  assert.equal(channel.cursor(), saved.cursor + 2);
  assert.deepEqual([channel.status().connected, channel.status().paired], [true, true]);
  assert.deepEqual(await channel.adapter.inspect({ credential, signal: AbortSignal.timeout(15_000) }), saved.account);
  const posts = () => server.seen.filter(({ url }) => url === '/v2/send');
  assert.equal((await channel.delivered[0]!.reply!('Nothing is due.')).kind, 'delivered');
  assert.deepEqual((JSON.parse(posts()[0]!.body) as { recipients: string[] }).recipients, [peer.chatId]);
  await assertSendRules(channel, saved, () => posts().length);
});
