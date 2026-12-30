// The real integration.call command and the real Gmail server process, against a fake Gmail.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { createInterface } from 'node:readline';
import test, { type TestContext } from 'node:test';
import { fileURLToPath } from 'node:url';
import { CommandRegistry } from '@difm/commands';
import { bindPluginFiles } from './composition/bridges/messaging-files.ts';
import { buildExternalMcpTools } from './external-mcp-tools.ts';

declare global { var difmSaved: string | undefined; }

function fakeGmail(log: string) {
  const { appendFileSync } = process.getBuiltinModule('node:fs');
  globalThis.fetch = async (input, init) => {
    const url = new URL(input as string);
    const method = String(init?.method);
    // Every draft write, whether it creates (POST) or replaces (PUT) one.
    if (/^P(?:OS|U)T$/u.test(method)) appendFileSync(log, String(init?.body) + '\n');
    if (url.pathname.endsWith('/profile')) return Response.json({ emailAddress: 'me@example.com' });
    // A read returns whatever the last write saved, as a draft's review would.
    if (url.pathname.endsWith('/drafts') && method === 'POST') {
      const wire = Buffer.from(JSON.parse(String(init?.body)).message.raw, 'base64url').toString();
      globalThis.difmSaved = wire.slice(wire.indexOf('\r\n\r\n') + 4).replace(/\s/g, '');
    }
    if (globalThis.difmSaved && method === 'GET') {
      const headers = [['From', 'me@example.com'], ['To', 'you@example.com'], ['Subject', 'Report']].map(([name, value]) => ({ name, value }));
      return Response.json({ id: 'draft1', message: { id: 'message1', threadId: 'thread1', payload: { mimeType: 'text/plain', headers,
        body: { data: Buffer.from(globalThis.difmSaved, 'base64').toString('base64url') } } } });
    }
    const raw = Buffer.from('Content-Type: text/plain\r\n\r\nAttached.\r\n').toString('base64url');
    return Response.json({ id: 'draft1', message: { id: 'message1', threadId: 'thread1', raw, payload: { mimeType: 'text/plain', headers: [] } } });
  };
}

async function gmailServer(t: TestContext, log: string) {
  const preload = 'data:text/javascript,' + encodeURIComponent(`(${fakeGmail.toString()})(${JSON.stringify(log)})`);
  const server = fileURLToPath(new URL('../../../../plugins/agent/gmail/server.mjs', import.meta.url));
  const child = spawn(process.execPath, ['--import', preload, server], {
    stdio: ['pipe', 'pipe', 'inherit'], env: { ...process.env, DIFM_MCP_ACCESS_TOKEN: 'synthetic' } });
  t.after(async () => { const closed = once(child, 'close'); child.stdin.end(); await closed; });
  const lines = createInterface({ input: child.stdout })[Symbol.asyncIterator]();
  const request = async (method: string, params: unknown) => {
    child.stdin.write(JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }) + '\n');
    return JSON.parse((await lines.next()).value as string).result;
  };
  const { tools } = await request('tools/list', {});
  return { tools, session: { listTools: async () => tools, close: async () => {},
    callTool: (input: unknown) => request('tools/call', input) } };
}

type Options = { item?: Record<string, unknown>; granted?: string[]; answer?: boolean; onCard?: (file: string) => Promise<void>; channel?: boolean; pluginId?: string };

async function fixture(t: TestContext, { item = {}, granted = [], answer = true, onCard, channel = false, pluginId = 'gmail' }: Options = {}) {
  const root = await mkdtemp(path.join(tmpdir(), 'difm-plugin-files-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const file = path.join(root, 'blob');
  const log = path.join(root, 'posts.jsonl');
  await writeFile(file, '%PDF fixture');
  const gmail = await gmailServer(t, log);
  const row = { name: 'Informe año.pdf', mime: 'application/pdf', size: 12, shared: true, ...item };
  const cards: { where: string; files: unknown }[] = [];
  const review = async (where: string, files: unknown) => { cards.push({ where, files }); await onCard?.(file); return answer; };
  const source = { id: 'gmail', pluginId, config: { label: 'Gmail' }, managedStdio: { externalRiskTools: ['mail.send_draft'] } };
  const connection = { source, tools: gmail.tools, session: gmail.session, status: 'ready', accessFor: () => 'write' };
  const mcp = { catalog: () => connection, lookup: () => connection, list: () => [], credentialRef: () => undefined,
    refreshTool: async () => {},
    policy: () => ({ hostConfirmation: () => 'none', confirmCall: async ({ request }: { request: { arguments: { files: unknown } } }) =>
      await review('integration', request.arguments.files) ? { confirmed: true } : { confirmed: false, result: { cancelled: true } } }) };
  const library = { library: { get: () => row }, files: { blobPath: () => file } };
  const files = bindPluginFiles({ library: library as never, scopeOf: () => ({ attachedFileIds: granted }) as never });
  const registry = new CommandRegistry({ newId: () => 'operation', now: () => 0, log: () => {},
    approve: (proposal) => review('command', proposal.preview?.rows?.map(({ value }) => value)) });
  for (const command of buildExternalMcpTools({ mcp: mcp as never, files })) registry.register(command as never);
  const context = { run: { id: 'run' }, principal: { id: 'desktop-operator' }, signal: new AbortController().signal };
  const caller = { actor: 'agent', origin: 'ai-run', scope: 'chat', turn: 'turn', signal: context.signal,
    chatScope: channel ? { channelMessage: true } : {}, tool: { context, options: {} } };
  const attach = () => registry.invoke('integration.call', { id: 'gmail', tool: 'mail.attach_file',
    arguments: { draftId: 'draft1', messageId: 'message1', fileId: 'a', fileName: row.name } }, caller as never);
  const create = (body = 'Attached.', extra = {}) => registry.invoke('integration.call', { id: 'gmail', tool: 'mail.create_draft',
    arguments: { to: ['you@example.com'], subject: 'Report', body, ...extra } }, caller as never);
  const posted = async () => (await readFile(log, 'utf8').catch((error: NodeJS.ErrnoException) => {
    if (error.code !== 'ENOENT') throw error;
    return '';
  })).split('\n').filter(Boolean).map((line) => Buffer.from(JSON.parse(line).message.raw, 'base64url').toString());
  return { cards, attach, create, posted };
}

test('the card names the file with its size and the approved bytes reach Gmail once', async (t) => {
  const { cards, attach, posted } = await fixture(t);
  await attach();
  assert.deepEqual(cards, [{ where: 'command', files: ['Informe año.pdf (PDF, 1 KB)'] }]);
  const [wire, ...others] = await posted();
  assert.equal(others.length, 0);
  assert.match(wire!, /filename\*=UTF-8''Informe%20a%C3%B1o\.pdf/u);
  assert.ok(wire!.includes(Buffer.from('%PDF fixture').toString('base64')));
});

test('another managed plugin cannot receive Library bytes through fileId', async (t) => {
  const { attach, posted } = await fixture(t, { pluginId: 'other' });
  await attach();
  assert.deepEqual(await posted(), []);
});

test('a private, oversized or unsupported file is refused before any card', async (t) => {
  for (const item of [{ shared: false }, { size: 300_000 }, { name: 'notes.txt', mime: 'text/plain' }, { name: 'a\r\nBcc: eve@example.com.pdf' }]) {
    const { cards, attach, posted } = await fixture(t, { item });
    await assert.rejects(attach(), /Nothing was sent/u);
    assert.deepEqual([cards, await posted()], [[], []]);
  }
});

test('a private file attached to this chat may go', async (t) => {
  const { attach, posted } = await fixture(t, { item: { shared: false }, granted: ['a'] });
  await attach();
  assert.equal((await posted()).length, 1);
});

test('a file that changes after approval never reaches the plugin', async (t) => {
  const { attach, posted } = await fixture(t, { onCard: (file) => writeFile(file, '%PDF different') });
  await assert.rejects(attach(), /changed or was removed after approval/u);
  assert.deepEqual(await posted(), []);
});

test('a declined card sends no file', async (t) => {
  const { attach, posted } = await fixture(t, { answer: false });
  await assert.rejects(attach());
  assert.deepEqual(await posted(), []);
});

test('a channel run lists the file on the one card it shows', async (t) => {
  const { cards, attach, posted } = await fixture(t, { channel: true });
  await attach();
  assert.deepEqual(cards, [{ where: 'integration', files: ['Informe año.pdf (PDF, 1 KB)'] }]);
  assert.equal((await posted()).length, 1);
});

test('creating a draft without attachments needs no card', async (t) => {
  const { cards, create, posted } = await fixture(t);
  await create(undefined);
  assert.deepEqual(cards, []);
  assert.equal((await posted()).length, 1);
});

test('a draft created with a Library file shows the file card and saves the approved bytes in one write', async (t) => {
  const { cards, create, posted } = await fixture(t);
  await create('Attached.', { files: [{ fileId: 'a', fileName: 'Informe año.pdf' }] });
  assert.deepEqual(cards, [{ where: 'command', files: ['Informe año.pdf (PDF, 1 KB)'] }]);
  const [wire, ...others] = await posted();
  assert.equal(others.length, 0);
  assert.ok(wire!.includes(Buffer.from('%PDF fixture').toString('base64')));
});

test('a declined draft with a file saves nothing', async (t) => {
  const { create, posted } = await fixture(t, { answer: false });
  await assert.rejects(create('Attached.', { files: [{ fileId: 'a', fileName: 'Informe año.pdf' }] }));
  assert.deepEqual(await posted(), []);
});

// The longest body the tool takes, in the two shapes that grow most on the way back.
for (const [shape, body] of [['another script', '報'.repeat(48_000)], ['newlines', '\n'.repeat(47_999) + '.']] as const) {
  test(`the review of the longest draft in ${shape} reaches the assistant whole`, async (t) => {
    const { create } = await fixture(t);
    const result = JSON.stringify(await create(body));
    // The body is JSON inside the wrapped text, and that text is stringified again here.
    const twice = JSON.stringify(JSON.stringify(body).slice(1, -1)).slice(1, -1);
    assert.ok(!result.includes('NOTE: truncated'));
    assert.ok(result.includes(twice), 'the whole body to approve is returned');
  });
}
