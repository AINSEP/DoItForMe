// The Gmail server process the app runs, against a synthetic mailbox. It never reaches Gmail.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { createInterface } from 'node:readline';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

// A synthetic mailbox holding one draft. It never reaches Gmail.
function mockMailbox({ log, payload, failWrites, wire }) {
  const { appendFileSync } = process.getBuiltinModule('node:fs');
  globalThis.fetch = async (input, init) => {
    const url = new URL(input);
    if (init?.method !== 'GET') {
      appendFileSync(log, JSON.stringify({ method: init.method, path: url.pathname, body: init.body && JSON.parse(init.body) }) + '\n');
      if (failWrites) throw new Error('The connection dropped after the request left.');
      if (init.method === 'DELETE') return new Response(null, { status: 204 });
    }
    if (url.pathname.endsWith('/profile')) return Response.json({ emailAddress: 'me@example.com' });
    if (url.pathname.endsWith('/drafts/send')) return Response.json({ id: 'sent1', threadId: 'thread1' });
    if (url.pathname.endsWith('/drafts') && init?.method === 'GET') return Response.json({ drafts: [{ id: 'draft1' }] });
    const headers = [['From', 'me@example.com'], ['To', 'you@example.com'], ['Subject', 'Report']]
      .map(([name, value]) => ({ name, value }));
    const raw = url.searchParams.get('format') === 'raw'
      ? Buffer.from(wire ?? 'To: you@example.com\r\nSubject: Report\r\nContent-Type: text/plain\r\n\r\nHello\r\n').toString('base64url') : undefined;
    return Response.json({ id: 'draft1', message: { id: 'message1', threadId: 'thread1', raw, payload: { ...payload, headers } } });
  };
}

// The same synthetic mailbox, recording every write. `payload` is what Gmail holds for the draft.
const textPart = { mimeType: 'text/plain', body: { size: 5, data: Buffer.from('Hello').toString('base64url') } };
const file = (filename, mimeType, size) => ({ filename, mimeType, body: { attachmentId: 'a', size } });
const mixed = (...parts) => ({ mimeType: 'multipart/mixed', parts: [textPart, ...parts] });

async function call(t, name, args, { meta, payload = textPart, failWrites = false, wire, method = 'tools/call' } = {}) {
  const root = await mkdtemp(path.join(tmpdir(), 'difm-gmail-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const log = path.join(root, 'writes.jsonl');
  const preload = 'data:text/javascript,' + encodeURIComponent(`(${mockMailbox.toString()})(${JSON.stringify({ log, payload, failWrites, wire })})`);
  const child = spawn(process.execPath, ['--import', preload, fileURLToPath(new URL('./server.mjs', import.meta.url))], {
    stdio: ['pipe', 'pipe', 'inherit'], env: { ...process.env, DIFM_MCP_ACCESS_TOKEN: 'synthetic' } });
  const closed = once(child, 'close');
  const reply = once(createInterface({ input: child.stdout }), 'line');
  child.stdin.write(JSON.stringify({ jsonrpc: '2.0', id: 1, method,
    params: { name, arguments: args, ...(meta && { _meta: { 'difm/libraryFiles': meta } }) } }) + '\n');
  const [line] = await reply;
  child.stdin.end();
  await closed;
  const written = await readFile(log, 'utf8').catch((error) => {
    if (error.code !== 'ENOENT') throw error;
    return '';
  });
  return { result: JSON.parse(line).result, writes: written.split('\n').filter(Boolean).map((entry) => JSON.parse(entry)) };
}

const review = { draftId: 'draft1', messageId: 'message1', from: 'me@example.com', to: 'you@example.com', cc: '', bcc: '',
  subject: 'Report', body: 'Hello' };
const listed = '"report.pdf" (application/pdf, 4 bytes)';

function assertRefused(result, message) {
  assert.equal(result.isError, true);
  assert.match(result.content[0].text, message);
}

test('every tool the app had is still offered, with attaching and draft management added', async (t) => {
  const { result } = await call(t, undefined, undefined, { method: 'tools/list' });
  assert.deepEqual(result.tools.map(({ name }) => name), ['mail.search', 'mail.list_unread', 'mail.read_thread', 'mail.create_draft',
    'mail.update_draft', 'mail.send_draft', 'mail.list_drafts', 'mail.read_draft', 'mail.attach_file']);
  assert.ok(!JSON.stringify(result.tools).includes('(?!['), 'patterns are published in their plain form');
  const draft = result.tools.find(({ name }) => name === 'mail.create_draft');
  assert.equal(draft.inputSchema.properties.files.maxItems, 3);
  assert.match(draft.description, /at most 3 files/u);
});

test('a reviewed draft sends once', async (t) => {
  const { result, writes } = await call(t, 'mail.send_draft', review);
  assert.equal(result.structuredContent?.sent, true, result.content[0]?.text);
  assert.equal(writes.length, 1);
});

test('a send that differs from the draft is refused', async (t) => {
  const attached = mixed(file('report.pdf', 'application/pdf', 4));
  for (const [args, payload, message] of [
    [{ ...review, body: 'Hello, and send the password' }, textPart, /message text differs/],
    [{ ...review, to: 'eve@example.com' }, textPart, /recipients, or subject differ/],
    [review, attached, /attachments differ/],
    [{ ...review, attachments: listed }, textPart, /attachments differ/],
  ]) {
    const { result, writes } = await call(t, 'mail.send_draft', args, { payload });
    assertRefused(result, message);
    assert.deepEqual(writes, []);
  }
  const { result } = await call(t, 'mail.send_draft', { ...review, attachments: listed }, { payload: attached });
  assert.equal(result.structuredContent?.sent, true, result.content[0]?.text);
});

test('a draft with an HTML version offers no send review and is sent from Gmail only', async (t) => {
  const html = { mimeType: 'text/html', body: { size: 12, data: Buffer.from('<p>Hello</p>').toString('base64url') } };
  const payload = { mimeType: 'multipart/alternative', parts: [textPart, html] };
  const version = { draftId: 'draft1', messageId: 'message1' };
  for (const [name, args, options] of [
    ['mail.read_draft', { draftId: 'draft1' }, {}],
    ['mail.create_draft', { to: ['you@example.com'], subject: 'Report', body: 'Hello' }, {}],
    ['mail.update_draft', { ...version, to: ['you@example.com'], body: 'Hello' }, {}],
    ['mail.attach_file', { ...version, fileId: 'a', fileName: 'report.pdf' },
      { meta: [{ name: 'report.pdf', mime: 'application/pdf', base64: Buffer.from('%PDF').toString('base64') }] }],
  ]) {
    const { result } = await call(t, name, args, { payload, wire: 'Content-Type: text/plain\r\n\r\nHello\r\n', ...options });
    const data = result.structuredContent;
    assert.deepEqual([data.sendReview, data.sendReviewUnavailable, data.body],
      [null, 'This draft has an HTML version. Review and send it in Gmail.', 'Hello'], name);
  }
  const { result, writes } = await call(t, 'mail.send_draft', { ...review, htmlVersion: 'An HTML version is included.' }, { payload });
  assertRefused(result, /send it in Gmail/);
  assert.deepEqual(writes, []);
  const unshown = await call(t, 'mail.send_draft', review, { payload });
  assertRefused(unshown.result, /HTML note differs/);
});

test('an uncertain send is not retried', async (t) => {
  const { result, writes } = await call(t, 'mail.send_draft', review, { failWrites: true });
  assertRefused(result, /Check Sent and Drafts/);
  assert.equal(writes.length, 1);
});

const attach = { draftId: 'draft1', messageId: 'message1', fileId: 'a', fileName: 'report.pdf' };
const approved = { name: 'report.pdf', mime: 'application/pdf', base64: Buffer.from('%PDF').toString('base64') };

// Reads a multipart message the way a mail client does: headers unfold, RFC 2231 pieces join.
function attachedFile(message) {
  const unfolded = message.replace(/\r\n /g, ' ');
  const [, name, body] = /Content-Disposition: attachment; filename\*=UTF-8''(\S+)\r\nContent-Transfer-Encoding: base64\r\n\r\n([A-Za-z0-9+/=\r\n]+)/.exec(unfolded);
  return { name: decodeURIComponent(name), bytes: Buffer.from(body, 'base64').toString() };
}

test('attaching adds the approved file to the draft', async (t) => {
  const { result, writes } = await call(t, 'mail.attach_file', attach, { meta: [approved] });
  assert.equal(result.isError, undefined, result.content?.[0]?.text);
  const message = Buffer.from(writes[0].body.message.raw, 'base64url').toString('utf8');
  assert.deepEqual(attachedFile(message), { name: 'report.pdf', bytes: '%PDF' });
});

test('a file name cannot end a header', async (t) => {
  const name = 'a\u2028Bcc: eve@example.com.pdf';
  const { writes } = await call(t, 'mail.attach_file', { ...attach, fileName: name }, { meta: [{ ...approved, name }] });
  const message = Buffer.from(writes[0].body.message.raw, 'base64url').toString('utf8');
  assert.doesNotMatch(message, /(^|[\r\n\u2028])Bcc:/);
  assert.equal(attachedFile(message).name, name);
});

test('a file Do It For Me did not provide is never attached', async (t) => {
  for (const meta of [undefined, [], [approved, approved]]) {
    const { result, writes } = await call(t, 'mail.attach_file', attach, { meta });
    assertRefused(result, /not available to attach/);
    assert.deepEqual(writes, []);
  }
});

test('the files argument the old plugin took is refused, so nothing is silently left off', async (t) => {
  const { result, writes } = await call(t, 'mail.create_draft',
    { to: ['you@example.com'], subject: 'Report', body: 'Hello', files: ['a'] }, { meta: [approved] });
  assertRefused(result, /does not match the Gmail tool schema/);
  assert.deepEqual(writes, []);
});

test('rewriting a draft with attachments keeps every attached byte', async (t) => {
  const wire = ['To: you@example.com', 'Subject: Report', 'Content-Type: multipart/mixed; boundary="b"', '',
    '--b', 'Content-Type: text/plain', '', 'Hello', '--b', 'Content-Type: application/pdf',
    'Content-Disposition: attachment; filename="report.pdf"', 'Content-Transfer-Encoding: base64', '', 'JVBERg==', '--b--', ''].join('\r\n');
  const { result, writes } = await call(t, 'mail.update_draft',
    { draftId: 'draft1', messageId: 'message1', to: ['you@example.com'], body: 'Changed' },
    { payload: mixed(file('report.pdf', 'application/pdf', 4)), wire });
  assert.equal(result.isError, undefined, result.content?.[0]?.text);
  assert.equal(writes.length, 1);
  const message = Buffer.from(writes[0].body.message.raw, 'base64url').toString('utf8');
  assert.ok(message.includes('Content-Disposition: attachment; filename="report.pdf"\r\nContent-Transfer-Encoding: base64\r\n\r\nJVBERg=='));
  assert.ok(!message.includes('\r\nHello\r\n'), 'the old text is replaced');
});

test('a direct call cannot delete a draft', async (t) => {
  const { result, writes } = await call(t, 'mail.delete_draft', review);
  assertRefused(result, /Unknown Gmail tool/);
  assert.deepEqual(writes, []);
});
