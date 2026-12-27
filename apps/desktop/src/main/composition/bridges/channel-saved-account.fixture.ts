// The real messaging service, vault and channel bridge over Jini's published channel server, against local
// stand-ins. State is seeded the way the app's own channel plugins left it, and nothing connects again.
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { cp, mkdtemp, readFile, realpath, rm, writeFile } from 'node:fs/promises';
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import type { TestContext } from 'node:test';
import { fileURLToPath } from 'node:url';
import { pluginChannel } from '@difm/contracts';
import { bindLocalPluginMcp } from '@difm/extensions/adapters';
import { migrateAppStorage } from '../../app-storage-migrations.ts';
import { createSqliteMessagingStore, startDesktopMessaging } from '@difm/messaging-notify/adapters';
import { migrateTaskRunner } from '@difm/tasks/adapters';
import { bindPluginChannel } from './plugin-messaging.ts';
import { bindMessagingVault } from './vault-messaging.ts';

export type Seen = { url: string; body: string; approval: string };
type Answer = (seen: Seen) => unknown;
type Listener = Parameters<typeof startDesktopMessaging>[0]['openListener'];
type Dispatch = Parameters<Listener>[0]['dispatch'];
export type Delivered = { channel: string; text: string; reply?: (text: string) => Promise<{ kind: string }> };

async function read(request: IncomingMessage) {
  let body = '';
  for await (const chunk of request) body += chunk;
  return body;
}

/** `answer` returns the JSON to send back; `undefined` drops the connection, as a lost network answer does. */
export async function standInServer(t: TestContext, answer: Answer) {
  const seen: Seen[] = [];
  const server = createServer(async (request: IncomingMessage, response: ServerResponse) => {
    const entry = { url: request.url!, body: await read(request), approval: String(request.headers['x-approval'] ?? '') };
    seen.push(entry);
    const reply = answer(entry);
    if (reply === undefined) return response.destroy();
    response.statusCode = entry.url.startsWith('/v2/send') ? 201 : 200;
    response.end(Buffer.isBuffer(reply) ? reply : JSON.stringify(reply));
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => { server.closeAllConnections(); server.close(); });
  return { seen, origin: `http://127.0.0.1:${(server.address() as AddressInfo).port}` };
}

/** Sends a server's vendor calls and sockets to the stand-in. The socket replays the frames the stand-in holds. */
function standInModule(origin: string, approvalEnv: string) {
  return `const local = globalThis.fetch;
const approval = process.env.${approvalEnv} ?? '';
globalThis.fetch = (url, init) => {
  const to = new URL(url);
  return local(${JSON.stringify(origin)} + to.pathname + to.search, { ...init, redirect: 'error',
    headers: { ...Object.fromEntries(new Headers(init?.headers)), 'x-approval': approval } });
};
globalThis.WebSocket = class extends EventTarget {
  static OPEN = 1;
  readyState = 1;
  constructor() {
    super();
    void local(${JSON.stringify(origin)} + '/__socket', { method: 'POST' }).then((reply) => reply.json())
      .then((frames) => { for (const frame of frames) this.dispatchEvent(Object.assign(new Event('message'), { data: JSON.stringify(frame) })); });
  }
  send() {}
  close() { this.readyState = 3; this.dispatchEvent(Object.assign(new Event('close'), { code: 1000 })); }
};
`;
}

type Published = { id: string; published: string; manifest: URL };

async function serverCopy(t: TestContext, { id, published, manifest }: Published, standIn: string | undefined) {
  const root = await realpath(await mkdtemp(path.join(tmpdir(), `difm-${id}-`)));
  t.after(() => rm(root, { recursive: true, force: true }));
  await cp(path.dirname(fileURLToPath(published)), root, { recursive: true });
  // As the desktop bundle does, the app's manifest replaces Jini's.
  const text = await readFile(manifest, 'utf8');
  await writeFile(path.join(root, 'plugin.json'), text);
  const servers = JSON.parse(await readFile(path.join(root, 'mcp.json'), 'utf8')) as { mcpServers: Record<string, { args: string[] }> };
  const entry = servers.mcpServers[id]!.args[0]!.replace('./', '');
  if (standIn) {
    await writeFile(path.join(root, 'stand-in.mjs'), standInModule(standIn, `JINI_${id.toUpperCase()}_APPROVED_TOOL`));
    await writeFile(path.join(root, entry), `import './stand-in.mjs';\n${await readFile(path.join(root, entry), 'utf8')}`);
  }
  const difm = (JSON.parse(text) as { extensions: { difm: { channel: unknown } } }).extensions.difm;
  return { root, entry, config: pluginChannel.parse(difm.channel) };
}

export type Saved = Published & {
  binding: string; account: { id: string; label: string }; credential: string;
  peer: { chatId: string; userId: string }; cursor?: number; standIn?: string;
};

/** The vault entry, pairing and cursor the app already holds for this account, written by its own stores. */
async function seed(userData: string, db: DatabaseSync, { id, binding, account, credential, peer, cursor }: Saved) {
  const vault = bindMessagingVault({ userData, id, binding });
  await vault.save({ account, credential });
  vault.close();
  const store = createSqliteMessagingStore({ db, namespace: id });
  const at = Date.now() - 60_000;
  store.pair({ accountId: account.id, pairing: { id: 'saved-pairing', ...peer, pairedAt: at } });
  if (cursor !== undefined) store.advance({ accountId: account.id, cursor, at });
  return () => store.cursor({ accountId: account.id, at: Date.now() })!;
}

async function database(t: TestContext) {
  const db = new DatabaseSync(':memory:');
  await migrateAppStorage({ db, file: ':memory:' });
  // The notification routes read the task queue's approvals; nothing is waiting in them.
  migrateTaskRunner({ db });
  const userData = await mkdtemp(path.join(tmpdir(), 'difm-channel-data-'));
  t.after(() => rm(userData, { recursive: true, force: true }));
  return { db, userData };
}

function start({ id, config, userData, db, call }: {
  id: string; config: ReturnType<typeof pluginChannel.parse>; userData: string; db: DatabaseSync; call: ReturnType<typeof bindLocalPluginMcp>;
}) {
  const delivered: Delivered[] = [];
  const reports: { operation: string; message: string }[] = [];
  const report = ({ operation, error }: { operation: string; error: unknown }) => {
    reports.push({ operation, message: error instanceof Error ? error.message : String(error) });
  };
  let dispatch: Dispatch | undefined;
  let adapter!: ReturnType<typeof bindPluginChannel>;
  const messaging = startDesktopMessaging({
    db, report,
    openListener: (input) => { dispatch = input.dispatch; return { problem: () => null, stop: () => {}, drain: async () => {} }; },
    listChannels: () => [{ id, name: id, config }],
    channelEnabled: () => true,
    openVault: (input) => bindMessagingVault({ userData, ...input }),
    openPlugin: (input) => adapter = bindPluginChannel({ ...input, call, report }),
    taskApprovals: { pending: () => false, decide: () => false },
    phone: { receive: async () => {}, reviews: { isPending: () => false, decide: () => false } },
    receive: async (input) => { delivered.push(input); },
    usePhoneTasks: () => false,
    audio: { noteProvider: () => null, transcribeNote: async () => '' },
    changed: () => {},
  });
  return { messaging, adapter, delivered, reports, dispatch: () => dispatch! };
}

export async function savedChannel(t: TestContext, saved: Saved) {
  const { id } = saved;
  const { db, userData } = await database(t);
  const { root, entry, config } = await serverCopy(t, saved, saved.standIn);
  // The vault entry is found by this address, so it has to stay what it was.
  assert.equal(config.binding, saved.binding);
  const plugin = () => ({ id, name: id, root, digest: 'a', bundled: true, enabled: true,
    mcpServers: [{ name: id, localEntry: entry, config: null }] });
  const call = bindLocalPluginMcp({ packages: { get: plugin, find: plugin } as never, appVersion: '1.0.0' });
  const channel = start({ id, config, userData, db, call });
  t.after(async () => {
    channel.messaging.stop();
    await call.close();
    await channel.messaging.drain();
    channel.messaging.close();
    db.close();
  });
  // Seeded before the first await after the start, so the first poll already finds it.
  const cursor = await seed(userData, db, saved);
  return { ...channel, cursor, status: () => channel.messaging.settings.connections()[0]! };
}

export async function until(done: () => boolean) {
  const deadline = Date.now() + 20_000;
  while (!done()) {
    assert.ok(Date.now() < deadline, 'The channel did not answer in time.');
    await new Promise((resolve) => setTimeout(resolve, 25));
  }
}

/** A send needs the grant for exactly this receiver and text, and an unanswered one reports only the error's class. */
export async function assertSendRules(channel: Awaited<ReturnType<typeof savedChannel>>, { credential, peer }: Saved, posts: () => number) {
  const { adapter, reports } = channel;
  const send = (text: string, grant?: object) => adapter.send({ credential, peer, text, requestReply: false, grant, signal: AbortSignal.timeout(15_000) });
  const before = posts();
  assert.deepEqual(await send('No card'), { kind: 'permanent-failure' });
  assert.deepEqual(await send('Changed', adapter.admit!({ peer, text: 'Approved' })), { kind: 'permanent-failure' });
  assert.equal(posts(), before);
  reports.length = 0;
  assert.deepEqual(await send('lost-answer', adapter.admit!({ peer, text: 'lost-answer' })), { kind: 'uncertain' });
  assert.deepEqual(reports, [{ operation: 'messaging.send', message: 'The channel send got no usable answer (TypeError).' }]);
}
