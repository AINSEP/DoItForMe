// The real channel bridge and Jini's real Telegram server, against a local stand-in for the Bot API.
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { cp, mkdtemp, readFile, realpath, rm, writeFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test, { type TestContext } from 'node:test';
import { fileURLToPath } from 'node:url';
import { bindLocalPluginMcp } from '@difm/extensions/adapters';
import { bindPluginChannel } from './plugin-messaging.ts';

const credential = '42:made_up_bot_credential_for_tests_only';
const peer = { chatId: '81', userId: '81' };
const hostEnv = { credential: 'JINI_TELEGRAM_BOT_TOKEN', approval: 'JINI_TELEGRAM_APPROVED_TOOL' };
const signal = () => new AbortController().signal;
type Seen = { method: string; marker: string; argv: string; body: string };

async function standIn(t: TestContext) {
  const seen: Seen[] = [];
  const voice = Buffer.alloc(512 * 1024, 7);
  const replies: Record<string, unknown> = {
    getMe: { id: 42, is_bot: true, username: 'made_up_test_bot' }, getWebhookInfo: { url: '' }, getFile: { file_path: 'voice/note.ogg' },
    getUpdates: [{ update_id: 9, message: { message_id: 3, date: 1_800_000_000, chat: { id: 81, type: 'private' },
      from: { id: 81, is_bot: false }, text: 'hello' } }],
    sendMessage: { chat: { id: 81 }, message_id: 5 }, sendDocument: { chat: { id: 81 }, message_id: 6 },
  };
  const server = createServer(async (request, response) => {
    let body = '';
    for await (const chunk of request) body += chunk;
    if (request.url!.startsWith('/file/')) return response.end(voice);
    const method = request.url!.slice(request.url!.lastIndexOf('/') + 1);
    seen.push({ method, marker: String(request.headers['x-marker']), argv: String(request.headers['x-argv']), body });
    if (replies[method] === 'hang') return;
    response.end(JSON.stringify({ ok: true, result: replies[method] }));
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => { server.closeAllConnections(); server.close(); });
  return { seen, replies, voice, origin: `http://127.0.0.1:${(server.address() as AddressInfo).port}` };
}

async function jiniTelegram(t: TestContext, origin: string) {
  const root = await realpath(await mkdtemp(path.join(tmpdir(), 'difm-telegram-')));
  t.after(() => rm(root, { recursive: true, force: true }));
  await cp(path.dirname(fileURLToPath(import.meta.resolve('@jini-ai/agent-plugins/telegram'))), root, { recursive: true });
  const entry = path.join(root, 'server.mjs');
  const transport = `const marker = process.env.JINI_TELEGRAM_APPROVED_TOOL ?? '';
const fixtureFetch = (url, init) => fetch(${JSON.stringify(origin)} + new URL(url).pathname,
  { ...init, headers: { ...init?.headers, 'x-marker': marker, 'x-argv': process.argv.join(' ') } });
`;
  const source = await readFile(entry, 'utf8');
  assert.ok(source.includes('fetch: globalThis.fetch,'));
  await writeFile(entry, transport + source.replace('fetch: globalThis.fetch,', 'fetch: fixtureFetch,'));
  return root;
}

async function channel(t: TestContext) {
  const bot = await standIn(t);
  const state = { enabled: true };
  const root = await jiniTelegram(t, bot.origin);
  const plugin = () => ({ id: 'telegram', name: 'Telegram', root, digest: 'a', bundled: true, enabled: state.enabled,
    mcpServers: [{ name: 'telegram', localEntry: 'server.mjs', config: null }] });
  const call = bindLocalPluginMcp({ packages: { get: plugin, find: plugin } as never, appVersion: '1.0.0' });
  t.after(() => call.close());
  const adapter = bindPluginChannel({ call, id: 'telegram', server: 'telegram', enabled: () => state.enabled, attachments: true, hostEnv });
  const send = (input: { grant?: object; text?: string; to?: typeof peer }) => adapter.send({ credential, peer: input.to ?? peer,
    text: input.text ?? 'Done', requestReply: false, grant: input.grant, signal: signal() });
  return { bot, state, call, adapter, send };
}

test('one grant sends one message to the approved receiver, and the credential stays out of results and arguments', async (t) => {
  const { bot, adapter, send } = await channel(t);
  const account = await adapter.inspect({ credential, signal: signal() });
  assert.deepEqual(account, { id: '42', label: 'made_up_test_bot' });
  const grant = adapter.admit!({ peer, text: 'Done' });
  const delivery = await send({ grant });
  assert.deepEqual(delivery, { kind: 'delivered', messageId: '5' });
  assert.deepEqual(await send({ grant }), { kind: 'permanent-failure' });
  const sends = bot.seen.filter(({ method }) => method === 'sendMessage');
  assert.deepEqual(sends.map(({ marker }) => marker), ['channel_deliver']);
  assert.equal(JSON.stringify([account, delivery, bot.seen.map(({ argv }) => argv)]).includes(credential), false);
});

test('a send without an approval, or with changed text or receiver, never reaches Telegram', async (t) => {
  const { bot, adapter, send } = await channel(t);
  const refused = { kind: 'permanent-failure' };
  assert.deepEqual(await send({}), refused);
  assert.deepEqual(await send({ grant: {} }), refused);
  assert.deepEqual(await send({ grant: adapter.admit!({ peer, text: 'Done' }), text: 'Something else' }), refused);
  assert.deepEqual(await send({ grant: adapter.admit!({ peer, text: 'Done' }), to: { chatId: '82', userId: '82' } }), refused);
  const attachment = { name: 'a.csv', mime: 'text/csv' as const, base64: Buffer.from('a,b').toString('base64') };
  assert.deepEqual(await adapter.attach!({ credential, peer, attachment, signal: signal() }), refused);
  assert.deepEqual(bot.seen, []);
});

test('receiving carries no approval, keeps the update ID as cursor, and files and voice notes still work', async (t) => {
  const { bot, adapter } = await channel(t);
  const updates = await adapter.poll!({ credential, cursor: 8, signal: signal() });
  assert.deepEqual(updates.map(({ cursor, message }) => [cursor, message?.text]), [[9, 'hello']]);
  assert.deepEqual(bot.seen.map(({ method, marker, body }) => [method, marker, JSON.parse(body).offset]), [['getUpdates', '', 9]]);
  const attachment = { name: 'a.csv', mime: 'text/csv' as const, base64: Buffer.from('a,b').toString('base64') };
  const grant = adapter.admit!({ peer, attachment });
  assert.deepEqual(await adapter.attach!({ credential, peer, attachment, grant, signal: signal() }), { kind: 'delivered', messageId: '6' });
  const clip = await adapter.loadAudio({ mediaId: 'clip', credential, signal: signal() });
  assert.deepEqual([clip.mime, Buffer.from(clip.base64, 'base64').equals(bot.voice)], ['audio/ogg', true]);
});

test('turning the channel off or quitting ends a receive that is still waiting', async (t) => {
  for (const stop of ['disable', 'quit'] as const) {
    const { bot, state, call, adapter } = await channel(t);
    bot.replies['getUpdates'] = 'hang';
    const started = Date.now();
    const poll = assert.rejects(adapter.poll!({ credential, signal: signal() }), /Could not receive messages/u);
    while (!bot.seen.length) await new Promise((resolve) => setTimeout(resolve, 20));
    if (stop === 'disable') { state.enabled = false; call.refresh(); }
    else await call.close();
    await poll;
    assert.ok(Date.now() - started < 8_000);
  }
});

test('channel inspection allows a slow local process to start before answering', async (t) => {
  const root = await realpath(await mkdtemp(path.join(tmpdir(), 'difm-channel-')));
  t.after(() => rm(root, { recursive: true, force: true }));
  await writeFile(path.join(root, 'server.mjs'), `
    import { createInterface } from 'node:readline';
    for await (const line of createInterface({ input: process.stdin })) {
      const { method, params, id } = JSON.parse(line);
      if (id === undefined) continue;
      if (method === 'initialize') await new Promise(resolve => setTimeout(resolve, 5200));
      const result = method === 'initialize'
        ? { protocolVersion: params.protocolVersion, capabilities: { tools: {} }, serverInfo: { name: 'fixture', version: '1' } }
        : { content: [], structuredContent: { id: '42', label: 'Test account' } };
      console.log(JSON.stringify({ id, jsonrpc: '2.0', result }));
    }
  `);
  const plugin = () => ({ id: 'fixture', name: 'Fixture', root, digest: 'a', bundled: true, enabled: true,
    mcpServers: [{ name: 'fixture', localEntry: 'server.mjs', config: null }] });
  const call = bindLocalPluginMcp({ packages: { get: plugin, find: plugin } as never, appVersion: '1.0.0' });
  t.after(() => call.close());
  const adapter = bindPluginChannel({ call, id: 'fixture', server: 'fixture', enabled: () => true, hostEnv });
  assert.deepEqual(await adapter.inspect({ credential, signal: signal() }), { id: '42', label: 'Test account' });
});
