import assert from 'node:assert/strict';
import test from 'node:test';
import { assertSendRules, savedChannel, standInServer, until } from './channel-saved-account.fixture.ts';

const credential = JSON.stringify({ appToken: `xapp-${'a'.repeat(20)}`, botToken: `xoxb-${'b'.repeat(20)}`, channelIds: ['C0000001'] });
const bot = 'U0000BOT';
const peer = { chatId: 'D0000001', userId: 'U0000001' };

test('a saved Slack app keeps its pairing and cursor, and only its paired user reaches the assistant', async (t) => {
  const ts = `${Math.floor(Date.now() / 1000)}.000100`;
  const event = (envelope: string, user: string, text: string, at = ts) => ({ type: 'events_api', envelope_id: envelope, payload: {
    team_id: 'T0000001', authorizations: [{ user_id: bot, is_bot: true }],
    event: { type: 'message', user, channel: peer.chatId, channel_type: 'im', text, ts: at } } });
  const server = await standInServer(t, ({ url, body }) => {
    if (url === '/__socket') return [{ type: 'hello' }, event('e0', 'U0000009', 'from a stranger', ts.replace('100', '099')), event('e1', peer.userId, 'What is due today?')];
    if (url === '/api/auth.test') return { ok: true, user_id: bot, bot_id: 'B0000001', team_id: 'T0000001', user: 'made_up_app' };
    if (url === '/api/apps.connections.open') return { ok: true, url: 'wss://made-up.slack.com/link' };
    if (body.includes('lost-answer')) return;
    return { ok: true, channel: peer.chatId, ts: `${Math.floor(Date.now() / 1000)}.000200` };
  });
  const saved = { id: 'slack', published: import.meta.resolve('@jini-ai/agent-plugins/slack'),
    manifest: new URL('../../../../../../plugins/agent/slack/plugin.json', import.meta.url), binding: 'https://slack.com', account: { id: bot, label: 'made_up_app' }, credential, peer,
    cursor: Date.now() + 3_600_000, standIn: server.origin };
  const channel = await savedChannel(t, saved);
  await until(() => channel.delivered.length > 0 && channel.cursor() > saved.cursor);

  assert.deepEqual(channel.delivered.map(({ text }) => text), ['What is due today?']);
  assert.equal(channel.cursor(), saved.cursor + 2);
  assert.deepEqual([channel.status().connected, channel.status().paired], [true, true]);
  assert.deepEqual(await channel.adapter.inspect({ credential, signal: AbortSignal.timeout(15_000) }), saved.account);
  const posts = () => server.seen.filter(({ url }) => url === '/api/chat.postMessage');
  assert.equal((await channel.delivered[0]!.reply!('Nothing is due.')).kind, 'delivered');
  assert.equal(posts()[0]!.approval, 'channel_deliver');
  assert.equal((JSON.parse(posts()[0]!.body) as { thread_ts: string }).thread_ts, ts);
  await assertSendRules(channel, saved, () => posts().length);
});
