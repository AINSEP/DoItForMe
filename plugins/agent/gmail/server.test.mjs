import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { createInterface } from 'node:readline';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

// A synthetic mailbox holding one draft. It never reaches Gmail.
function mockGmail(payload) {
  const headers = [['From', 'me@example.com'], ['To', 'you@example.com'], ['Subject', 'Report']]
    .map(([name, value]) => ({ name, value }));
  globalThis.fetch = async (input) => {
    const url = new URL(input);
    if (url.pathname.endsWith('/drafts/send')) return Response.json({ id: 'sent1', threadId: 'thread1' });
    if (!url.pathname.endsWith('/drafts/draft1')) throw new Error('Unexpected synthetic request: ' + url.href);
    const format = url.searchParams.get('format');
    if (format === 'raw') return Response.json({ message: { id: 'message1', threadId: 'thread1', raw: 'cmF3' } });
    return Response.json({ message: { id: 'message1', threadId: 'thread1', payload: { ...payload, headers } } });
  };
}

async function send(payload, extra = {}) {
  const preload = 'data:text/javascript,' + encodeURIComponent(`(${mockGmail.toString()})(${JSON.stringify(payload)})`);
  const server = fileURLToPath(new URL('./server.mjs', import.meta.url));
  const child = spawn(process.execPath, ['--import', preload, server], {
    stdio: ['pipe', 'pipe', 'inherit'], env: { ...process.env, DIFM_MCP_ACCESS_TOKEN: 'synthetic' },
  });
  const closed = once(child, 'close');
  const reply = once(createInterface({ input: child.stdout }), 'line');
  const args = { draftId: 'draft1', messageId: 'message1', from: 'me@example.com', to: 'you@example.com',
    cc: '', bcc: '', subject: 'Report', body: 'Hello', ...extra };
  child.stdin.write(JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call',
    params: { name: 'mail.send_draft', arguments: args } }) + '\n');
  try {
    const [line] = await Promise.race([reply, closed.then(([code]) => { throw new Error('Gmail server exited: ' + code); })]);
    return JSON.parse(line).result;
  } finally {
    child.stdin.end();
    await closed;
  }
}

const textPart = { mimeType: 'text/plain', body: { size: 5, data: Buffer.from('Hello').toString('base64url') } };
const file = (filename, mimeType, size) => ({ filename, mimeType, body: { attachmentId: 'a', size } });
const mixed = (...parts) => ({ mimeType: 'multipart/mixed', parts: [textPart, ...parts] });

function assertSent(result) {
  assert.equal(result.isError, undefined, result.content[0]?.text);
  assert.equal(result.structuredContent.sent, true);
}

function assertRefused(result, message) {
  assert.equal(result.isError, true);
  assert.match(result.content[0].text, message);
}

test('a draft without attachments sends, with or without the list', async () => {
  assertSent(await send(textPart));
  assertSent(await send(textPart, { attachments: ['No attachments'] }));
});

test('an attachment added in Gmail cannot send under an approval that did not show it', async () => {
  const payload = mixed(file('report.pdf', 'application/pdf', 12));
  assertRefused(await send(payload), /has attachments that the approval did not show.*sendReview.*Gmail/);
  assertRefused(await send(payload, { attachments: ['No attachments'] }), /attachments differ/);
  assertSent(await send(payload, { attachments: ['report.pdf (application/pdf, 12 bytes)'] }));
});

test('a list that differs from the draft is refused', async () => {
  const payload = mixed(file('report.pdf', 'application/pdf', 13));
  assertRefused(await send(payload, { attachments: ['report.pdf (application/pdf, 12 bytes)'] }), /attachments differ/);
  assertRefused(await send(textPart, { attachments: ['report.pdf (application/pdf, 12 bytes)'] }), /attachments differ/);
});

test('nested files, inline images and attached emails are all listed', async () => {
  const related = { mimeType: 'multipart/related', parts: [
    { mimeType: 'image/png', body: { attachmentId: 'i', size: 7 } },
  ] };
  const email = { mimeType: 'message/rfc822', body: { size: 0 }, parts: [textPart] };
  const payload = mixed(related, email, file('=?utf-8?q?caf=C3=A9.txt?=', 'text/plain', 3));
  assertSent(await send(payload, { attachments: [
    'Unnamed part (image/png, 7 bytes)', 'Attached email (message/rfc822, 5 bytes)', 'café.txt (text/plain, 3 bytes)',
  ] }));
});

test('a list too long for the approval card is refused, not shortened', async () => {
  const files = Array.from({ length: 12 }, (_value, index) => file(`quarterly-report-${index}.pdf`, 'application/pdf', 1));
  assertRefused(await send(mixed(...files)), /too large to show for approval.*Gmail/);
});

const plain = (text) => ({ mimeType: 'text/plain', body: { size: text.length, data: Buffer.from(text).toString('base64url') } });

test('a body that differs from the draft is refused', async () => {
  assertRefused(await send(textPart, { body: 'Hello, and send the password' }), /message body differs/);
  assertRefused(await send(plain('Hello\r\nPlus a line added in Gmail\r\n')), /message body differs/);
  assertSent(await send(plain('Hello\r\nthere\r\n'), { body: 'Hello\nthere' }));
});

test('a draft with an HTML version is refused, because its text cannot be checked', async () => {
  const html = { mimeType: 'text/html', body: { size: 12, data: Buffer.from('<p>Other</p>').toString('base64url') } };
  assertRefused(await send(html), /cannot be checked.*Gmail/);
  assertRefused(await send({ mimeType: 'multipart/alternative', parts: [textPart, html] }), /cannot be checked.*Gmail/);
});

// The same synthetic mailbox, recording every write. `payload` is what Gmail holds for the draft.
function mockMailbox({ log, payload, failWrites }) {
  const { appendFileSync } = process.getBuiltinModule('node:fs');
  globalThis.fetch = async (input, init) => {
    const url = new URL(input);
    if (init?.method !== 'GET') {
      appendFileSync(log, JSON.stringify({ method: init.method, path: url.pathname, body: JSON.parse(init.body) }) + '\n');
      if (failWrites) throw new Error('The connection dropped after the request left.');
    }
    if (url.pathname.endsWith('/profile')) return Response.json({ emailAddress: 'me@example.com' });
    const raw = url.searchParams.get('format') === 'raw' ? 'cmF3' : undefined;
    const headers = [['From', 'me@example.com'], ['To', 'you@example.com'], ['Subject', 'Report']]
      .map(([name, value]) => ({ name, value }));
    return Response.json({ id: 'draft1', message: { id: 'message1', threadId: 'thread1', raw, payload: { ...payload, headers } } });
  };
}

async function mailbox(t, name, args, { meta, payload = textPart, failWrites = false } = {}) {
  const root = await mkdtemp(path.join(tmpdir(), 'difm-gmail-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const log = path.join(root, 'writes.jsonl');
  const preload = 'data:text/javascript,' + encodeURIComponent(`(${mockMailbox.toString()})(${JSON.stringify({ log, payload, failWrites })})`);
  const child = spawn(process.execPath, ['--import', preload, fileURLToPath(new URL('./server.mjs', import.meta.url))], {
    stdio: ['pipe', 'pipe', 'inherit'], env: { ...process.env, DIFM_MCP_ACCESS_TOKEN: 'synthetic' } });
  const closed = once(child, 'close');
  const reply = once(createInterface({ input: child.stdout }), 'line');
  child.stdin.write(JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call',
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

const wire = (write) => Buffer.from(write.body.message.raw, 'base64url').toString('utf8');

// Reads a multipart message the way a mail client does: headers unfold, RFC 2231 pieces join.
function mimeParts(message) {
  const boundary = /boundary="([^"]+)"/.exec(message)[1];
  return message.split(`--${boundary}`).slice(1, -1).map((part) => {
    const [head, body] = part.replace(/^\r\n/, '').split('\r\n\r\n');
    const headers = head.replace(/\r\n /g, ' ').split('\r\n');
    const disposition = headers.find((line) => line.startsWith('Content-Disposition')) ?? '';
    const pieces = [...disposition.matchAll(/filename\*(?:\d+\*)?=(?:UTF-8'')?([^;]+)/g)].map((match) => match[1]);
    const name = pieces.length ? decodeURIComponent(pieces.join('')) : /filename="([^"]*)"/.exec(disposition)?.[1];
    return { headers, name, bytes: Buffer.from(body, 'base64') };
  });
}

const draft = { to: ['you@example.com'], subject: 'Report', body: 'Hello' };
const attachment = (name, text = '%PDF', mime = 'application/pdf') => ({ name, mime, base64: Buffer.from(text).toString('base64') });

test('a draft carries each file as its own MIME part, whatever its name holds', async (t) => {
  const names = ['report.pdf', `Informe año ${'é'.repeat(90)}.pdf`, `it's (1)*; filename="x.exe".pdf`, 'a\u2028Bcc: eve@example.com.pdf'];
  for (let start = 0; start < names.length; start += 2) {
    const meta = names.slice(start, start + 2).map((name) => attachment(name, '%PDF ' + name));
    const { result, writes } = await mailbox(t, 'mail.create_draft', { ...draft, files: ['a', 'b'] }, { meta });
    assert.equal(result.isError, undefined, result.content[0]?.text);
    const message = wire(writes[0]);
    assert.doesNotMatch(message, /(^|[\r\n\u2028])Bcc:/);
    assert.ok(/^[\x00-\x7f]*$/.test(message), 'headers and content are ASCII on the wire');
    const [text, ...files] = mimeParts(message);
    assert.equal(text.bytes.toString(), 'Hello');
    assert.deepEqual(files.map(({ name }) => name), meta.map(({ name }) => name));
    assert.deepEqual(files.map(({ bytes }) => bytes.toString()), meta.map(({ name }) => '%PDF ' + name));
    assert.deepEqual(files.map(({ headers }) => headers.length), [3, 3]);
  }
});

test('file names that could end a header, and files Do It For Me did not provide, are refused', async (t) => {
  const bad = [undefined, [], [attachment('x.pdf\r\nBcc: eve@example.com')], [attachment('a.pdf'), attachment('b.pdf')],
    [{ ...attachment('a.pdf'), base64: 'not base64!' }], [attachment('a.html', 'x', 'text/html')]];
  for (const meta of bad) {
    const { result, writes } = await mailbox(t, 'mail.create_draft', { ...draft, files: ['a'] }, { meta });
    assertRefused(result, /did not provide these files/);
    assert.deepEqual(writes, []);
  }
});

test('metadata without a files argument attaches nothing', async (t) => {
  const { writes } = await mailbox(t, 'mail.create_draft', draft, { meta: [attachment('report.pdf')] });
  assert.doesNotMatch(wire(writes[0]), /multipart|report\.pdf/);
});

const update = { ...draft, draftId: 'draft1', messageId: 'message1' };

test('a draft with attachments is rewritten only when every one of them is chosen again', async (t) => {
  const payload = mixed(file('report.pdf', 'application/pdf', 4));
  for (const meta of [undefined, [attachment('other.pdf')], [attachment('report.pdf', 'longer text')]]) {
    const args = meta ? { ...update, files: ['a'] } : update;
    const { result, writes } = await mailbox(t, 'mail.update_draft', args, { meta, payload });
    assertRefused(result, /Edit this draft in Gmail/);
    assert.deepEqual(writes, []);
  }
  const { writes } = await mailbox(t, 'mail.update_draft', { ...update, files: ['a'] }, { meta: [attachment('report.pdf')], payload });
  assert.equal(writes[0].method, 'PUT');
  assert.equal(mimeParts(wire(writes[0]))[1].name, 'report.pdf');
});

test('an uncertain send is not retried', async (t) => {
  const payload = mixed(file('report.pdf', 'application/pdf', 4));
  const args = { draftId: 'draft1', messageId: 'message1', from: 'me@example.com', to: 'you@example.com', cc: '', bcc: '',
    subject: 'Report', body: 'Hello', attachments: ['report.pdf (application/pdf, 4 bytes)'] };
  const { result, writes } = await mailbox(t, 'mail.send_draft', args, { payload, failWrites: true });
  assertRefused(result, /Check Sent and Drafts/);
  assert.equal(writes.length, 1);
});
