import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { createInterface } from 'node:readline';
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
