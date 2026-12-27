import assert from 'node:assert/strict';
import test from 'node:test';
import { assertSendRules, savedChannel, standInServer, until } from './channel-saved-account.fixture.ts';

const snowflake = (at: number) => String(BigInt(at - 1_420_070_400_000) << 22n);
const credential = JSON.stringify({ botToken: 'made.up.token', channelIds: ['400000000000000001'] });
const bot = '300000000000000001';
const peer = { chatId: 'dm:500000000000000001', userId: '600000000000000001' };

test('a saved Discord bot keeps its pairing and cursor, and only its paired user reaches the assistant', async (t) => {
  const at = Date.now();
  const message = (id: number, user: string, content: string) => ({ op: 0, t: 'MESSAGE_CREATE', d: {
    id: snowflake(at + id), channel_id: peer.chatId.slice(3), author: { id: user }, type: 0, content } });
  const question = message(1, peer.userId, 'What is due today?');
  const server = await standInServer(t, ({ url, body }) => {
    if (url === '/__socket') {
      return [{ op: 10, d: { heartbeat_interval: 45_000 } }, { op: 0, t: 'READY', d: { session_id: 's1' } },
        message(0, '700000000000000001', 'from a stranger'), question];
    }
    if (body.includes('lost-answer')) return;
    return { id: snowflake(Date.now()), channel_id: peer.chatId.slice(3) };
  });
  const saved = { id: 'discord', published: import.meta.resolve('@jini-ai/agent-plugins/discord'),
    manifest: new URL('../../../../../../plugins/agent/discord/plugin.json', import.meta.url), binding: 'https://discord.com', account: { id: bot, label: 'made_up_bot' }, credential, peer,
    cursor: at + 3_600_000, standIn: server.origin };
  const channel = await savedChannel(t, saved);
  await until(() => channel.delivered.length > 0 && channel.cursor() > saved.cursor);

  assert.deepEqual(channel.delivered.map(({ text }) => text), ['What is due today?']);
  assert.equal(channel.cursor(), saved.cursor + 2);
  assert.deepEqual([channel.status().connected, channel.status().paired], [true, true]);
  const posts = () => server.seen.filter(({ url }) => url.endsWith('/messages'));
  const reply = await channel.delivered[0]!.reply!('Nothing is due.');
  assert.equal(reply.kind, 'delivered');
  const [post] = posts();
  assert.equal(post!.approval, 'channel_deliver');
  assert.equal((JSON.parse(post!.body) as { message_reference: { message_id: string } }).message_reference.message_id, question.d.id);
  await assertSendRules(channel, saved, () => posts().length);
  // Jini's server takes at most 1800 characters. A longer text is refused before it starts, never reported as unknown.
  const long = 'x'.repeat(1801);
  const before = posts().length;
  assert.deepEqual(await channel.adapter.send({ credential, peer, text: long, requestReply: false, grant: channel.adapter.admit!({ peer, text: long }),
    signal: AbortSignal.timeout(15_000) }), { kind: 'permanent-failure' });
  assert.equal(posts().length, before);
});
