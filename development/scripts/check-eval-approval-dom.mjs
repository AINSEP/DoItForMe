// Static dry check. Builds the actual app confirmation documents, parses DOM without script
// execution, and exercises the harness reader. No browser, app launch, model or eval runner.
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { JSDOM } from 'jsdom';
import { createChatApprovalCards } from '../../apps/desktop/src/main/composition/bridges/chat-adapters.ts';
import { cardAnswer, decisionLabel, readCardDom } from '../../evals/lib/approval-card.mjs';

for (const [id, title, label, danger] of [
  ['trash.purge', 'Delete permanently?', 'Delete permanently', true],
  ['watch.run_now', 'Run watch now', 'Run now', false],
  ['files.delete', 'Move files to Trash?', 'Move to Trash', true],
  ['tab.submit_form', 'Submit website form?', 'Submit form', false],
]) {
  const cards = createChatApprovalCards();
  const controller = new AbortController();
  const turn = {
    owner: 'app', threadId: randomUUID(), messageId: randomUUID(), runId: randomUUID(),
    lifetime: controller.signal, approvalClosed() {},
  };
  const rendered = new Promise((resolve) => { turn.approvalOpened = resolve; });
  const ask = cards.ask({ turn, record() {}, proposal: {
    signal: controller.signal, danger, descriptor: { id, metadata: { title, actionVerb: label } },
    details: [{ label: 'Destination', value: 'https://fixture.invalid/form' }],
  } });
  const resource = await rendered;
  const dom = new JSDOM(resource.resource.text);
  try {
    const surface = dom.window.document.querySelector('.mcpui-surface');
    const card = readCardDom(surface);
    assert.equal(card.title, title.endsWith('?') ? title : title + '?');
    assert.equal(card.destination, 'https://fixture.invalid/form');
    for (const [decision, expected] of [['confirm', label], ['cancel', 'Decline']]) {
      const button = surface.querySelector(`button[data-mcpui-action="${decision}"]`);
      assert.equal(button.textContent, expected);
      assert.match(expected, decisionLabel[decision]);
      assert.ok(card.labels.includes(expected));
      assert.notEqual(cardAnswer(card, decision).__exchangeId, cards.pending().cardId);
      assert.equal(cardAnswer(card, decision).decision, decision);
    }
    // The fallback still has the actual card's action plan if the button cannot be located.
    surface.querySelector('button[data-mcpui-action="confirm"]').remove();
    const missing = readCardDom(surface);
    const answer = cardAnswer(missing, 'confirm');
    assert.ok(!missing.labels.includes(label));
    assert.equal(cardAnswer({ ...missing, hasChoices: true }, 'confirm'), undefined);
    assert.deepEqual(cards.answer({ conversationId: turn.threadId, answer }), { delivered: true });
    assert.equal(await ask, true);
  } finally {
    controller.abort();
    dom.window.close();
  }
}
console.log('Approval DOM dry check passed (4 app-generated cards).');
