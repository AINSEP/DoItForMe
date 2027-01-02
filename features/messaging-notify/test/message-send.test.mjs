import assert from 'node:assert/strict';
import { test } from 'node:test';
import { bindMessageTools } from '../dist/tools/index.js';

const pdf = () => ({ name: 'report.pdf', mime: 'application/pdf', size: 4, shared: true });

function fixture({ items = { a: pdf() }, attaches = true, deliveries = [], onApprove, granted = [], content: supplied } = {}) {
  const log = { cards: [], fileCards: [], texts: [], attached: [] };
  const content = supplied ?? Object.fromEntries(Object.keys(items).map((id) => [id, Buffer.from('%PDF')]));
  const [send] = bindMessageTools({
    messaging: {
      target: () => ({ name: 'Telegram', account: 'fixture_bot', peer: { id: 'p', chatId: '3' }, attaches }),
      send: async ({ text }) => { log.texts.push(text); return { status: 'sent', messageId: '1' }; },
      attach: async ({ attachment }) => { log.attached.push(attachment); return { kind: deliveries.shift() ?? 'delivered', messageId: '2' }; },
      receipt: () => ({ state: 'unavailable' }),
    },
    files: { item: (id) => items[id], granted: () => granted, read: async (id) => content[id] },
    approveSend: async ({ request }) => { log.cards.push(request.arguments); return { confirmed: true }; },
    approveFileSend: async ({ request }) => { log.fileCards.push(request.arguments); onApprove?.(content); return { confirmed: true }; },
    externalWritesAllowed: () => true,
  });
  const context = { run: { id: 'run' }, principal: { id: 'desktop-operator' }, signal: new AbortController().signal };
  const caller = { kind: 'agent', tool: { context } };
  return { log, run: async (files) => (await send.prepare({ channel: 'telegram', text: 'Here it is', ...(files && { files }) }, caller).apply()).output };
}

test('the card lists each file and the approved bytes are the ones attached', async () => {
  const { log, run } = fixture();
  const result = await run(['a']);
  assert.deepEqual(log.fileCards[0].files, ['report.pdf (PDF, 1 KB)']);
  assert.equal(log.fileCards[0].text, 'Here it is');
  assert.deepEqual(log.cards, []);
  assert.deepEqual([log.fileCards[0].channel, log.fileCards[0].account, log.fileCards[0].recipient], ['Telegram', 'fixture_bot', '3']);
  assert.equal(Buffer.from(log.attached[0].base64, 'base64').toString(), '%PDF');
  assert.deepEqual(result.files, [{ name: 'report.pdf', status: 'sent' }]);
  assert.equal(result.note, undefined);
});

test('a file that cannot go refuses the whole message before any card', async () => {
  for (const options of [
    { attaches: false },
    { items: { a: { ...pdf(), size: 262_501 } } },
    { items: { a: { ...pdf(), name: 'notes.txt', mime: 'text/plain' } } },
    { items: { a: { ...pdf(), shared: false } } },
    { items: {} },
  ]) {
    const { log, run } = fixture(options);
    await assert.rejects(run(['a']), /Nothing was sent/u);
    assert.deepEqual([log.cards, log.fileCards, log.texts, log.attached], [[], [], [], []]);
  }
});

test('a private file attached to this chat can be sent', async () => {
  const { log, run } = fixture({ items: { a: { ...pdf(), shared: false } }, granted: ['a'] });
  assert.equal((await run(['a'])).status, 'sent');
  assert.deepEqual(log.texts, ['Here it is']);
  assert.deepEqual(log.attached, [{ name: 'report.pdf', mime: 'application/pdf', base64: Buffer.from('%PDF').toString('base64') }]);
});

test('a file that changes after approval sends nothing', async () => {
  const { log, run } = fixture({ onApprove: (content) => { content.a = Buffer.from('%XYZ'); } });
  assert.equal((await run(['a'])).status, 'not_sent');
  assert.deepEqual([log.texts, log.attached], [[], []]);
});

test('a failed file stops the rest and reports what arrived, without a retry', async () => {
  const items = { a: pdf(), b: { ...pdf(), name: 'two.pdf' }, c: { ...pdf(), name: 'three.pdf' } };
  const { log, run } = fixture({ items, deliveries: ['delivered', 'uncertain'] });
  const result = await run(['a', 'b', 'c']);
  assert.deepEqual(log.attached.map(({ name }) => name), ['report.pdf', 'two.pdf']);
  assert.deepEqual(result.files.map(({ status }) => status), ['sent', 'unknown', 'not_sent']);
  assert.match(result.note, /Delivered: the text, report\.pdf\. Not delivered: two\.pdf \(unknown\), three\.pdf \(not_sent\)/u);
});

test('the largest file shows the same limit the refusal names', async () => {
  const { log, run } = fixture({ items: { a: { ...pdf(), size: 262_500 } }, content: { a: Buffer.alloc(262_500) } });
  await run(['a']);
  assert.deepEqual(log.fileCards[0].files, ['report.pdf (PDF, 256 KB)']);
  assert.deepEqual(Buffer.from(log.attached[0].base64, 'base64'), Buffer.alloc(262_500));
});
