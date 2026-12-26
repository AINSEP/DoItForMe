import assert from 'node:assert/strict';
import { test } from 'node:test';
import { JSDOM } from 'jsdom';
import { cardAnswer, readPendingCard } from './approval-card.mjs';
import { ainsepTurnControl } from './ainsep-approval.mjs';
import { finishApprovals, pollApproval } from './turn-approval.mjs';

// Playwright locator double for inert HTML. No browser, app host, or engine is needed.
class Locator {
  constructor(nodes) { this.nodes = nodes; }
  locator(selector) {
    const css = selector.replaceAll(':visible', '');
    const nodes = this.nodes.flatMap((node) => [...node.querySelectorAll(css)]);
    return new Locator(selector === css ? nodes : nodes.filter((node) => !node.closest('[hidden]')));
  }
  getByRole(role, { name } = {}) {
    if (role === 'link') return new Locator([]);
    assert.equal(role, 'button');
    return new Locator(this.locator('button:visible').nodes.filter((node) =>
      !name || name.test(node.getAttribute('aria-label') ?? node.textContent)));
  }
  and(other) { return new Locator(this.nodes.filter((node) => other.nodes.includes(node))); }
  first() { return new Locator(this.nodes.slice(0, 1)); }
  async all() { return this.nodes.map((node) => new Locator([node])); }
  async count() { return this.nodes.length; }
  async isVisible() { return this.nodes.length === 1 && !this.nodes[0].closest('[hidden]'); }
  async evaluate(fn, arg) { return fn(this.nodes[0], arg); }
  async innerText() { return this.nodes[0].textContent; }
  async getAttribute(name) { return this.nodes[0].getAttribute(name); }
  async isEnabled() { return !this.nodes[0].disabled; }
  async click() { this.nodes[0].click(); }
  contentFrame() { return new Locator([this.nodes[0].contentDocument]); }
  frames() { return [this]; }
  mainFrame() { return this; }
}

function fixture(t, html) {
  const dom = new JSDOM(html);
  t.after(() => dom.window.close());
  const document = dom.window.document;
  return { document, page: new Locator([document]) };
}

const inline = (buttons, id = 'pending') =>
  `<section data-approval-card="${id}"><div data-approval-inline="Review changes">${buttons}</div></section>`;
const deny = '<button data-approval-decision="cancel">Rechazar todo</button>';

test('clicks the tagged inline denial only inside the matching pending card', async (t) => {
  const { page, document } = fixture(t, inline(deny, 'other') + inline('<button>Deny</button>' + deny));
  const clicked = [];
  document.querySelectorAll('button').forEach((button) => button.addEventListener('click', () => clicked.push(button)));
  const { card, control, surfaces } = await readPendingCard(page, 'pending', 'cancel');
  assert.equal(card.title, 'Review changes');
  assert.equal(surfaces[0].inline, true);
  assert.equal(await control.isEnabled(), true);
  await control.click();
  assert.deepEqual(clicked, [document.querySelector('[data-approval-card="pending"] [data-approval-decision]')]);
  assert.equal(cardAnswer(card, 'cancel'), undefined);
});

test('does not infer an inline decision from a label or from a choice submit button', async (t) => {
  const { page } = fixture(t, inline(deny + '<button type="submit">Approve</button>') + inline('<button>Deny</button>', 'untagged'));
  for (const [id, decision] of [['pending', 'confirm'], ['untagged', 'cancel']]) {
    const { card, control } = await readPendingCard(page, id, decision);
    assert.equal(card.hasChoices, true);
    assert.equal(control, undefined);
    assert.equal(cardAnswer(card, decision), undefined);
  }
});

test('does not choose between two matching inline controls, or hide a disabled one', async (t) => {
  const { page } = fixture(t, inline(deny + deny, 'ambiguous') + inline(deny.replace('<button', '<button disabled')));
  assert.equal((await readPendingCard(page, 'ambiguous', 'cancel')).control, undefined);
  const { control } = await readPendingCard(page, 'pending', 'cancel');
  assert.equal(await control.isEnabled(), false);
});

test('preserves the tagged MCP-UI iframe decision and plan', async (t) => {
  const { page, document } = fixture(t, '<div data-approval-card="pending"><iframe></iframe></div>');
  const frame = document.querySelector('iframe').contentDocument;
  const answer = { __exchangeId: '12345678-1234-4234-8234-123456789abc', decision: 'cancel' };
  const plan = JSON.stringify({ cancel: { toolName: 'chat.answerApproval', params: answer } });
  frame.body.innerHTML = `<div class="mcpui-surface"><h1>Move item</h1><button data-mcpui-action="cancel">Afbryd</button></div>
    <script>  var PLAN = ${plan};</script>`;
  const { card, control } = await readPendingCard(page, 'pending', 'cancel');
  assert.equal(card.title, 'Move item');
  assert.equal(await control.getAttribute('data-mcpui-action'), 'cancel');
  assert.deepEqual(cardAnswer(card, 'cancel'), answer);
});

test('uses the scoped action when the iframe changes its heading, layout and button text', async (t) => {
  const { page, document } = fixture(t, '<div data-approval-card="pending"><iframe></iframe></div>');
  const frame = document.querySelector('iframe').contentDocument;
  frame.body.innerHTML = '<article><h2>Review request</h2><button data-mcpui-action="confirm">Proceed with request</button></article>';
  const { card, control } = await readPendingCard(page, 'pending', 'confirm');
  assert.equal(card.title, 'Review request');
  assert.equal(await control.getAttribute('data-mcpui-action'), 'confirm');
  assert.equal(cardAnswer(card, 'confirm'), undefined);
});

const approve = '<button data-approval-decision="confirm">Continue</button>';
const pending = { cardId: 'pending', conversationId: 'chat', messageId: 'reply' };

function approvalFixture(t, html) {
  const { page, document } = fixture(t, html);
  const state = {
    page, readPending: async () => pending, approvals: [], autoApprove: true,
    buttons: () => [], confirmAppDialog: () => false,
    civilNow: Date.now, decision: 'confirm', kind: 'approved', log() {},
  };
  return { state, document };
}

test('answers both matching cards in one turn and only runs preconditions once', async (t) => {
  const second = { ...pending, cardId: 'second' };
  const { state } = approvalFixture(t, inline(approve) + inline(approve, second.cardId));
  state.readPending = async () => ({ ...pending, waiting: [pending, second] });
  state.approvalTitle = 'Review changes';
  let before = 0;
  state.beforeApproval = () => { before++; };
  await pollApproval(state);
  await pollApproval(state);
  await finishApprovals(state);
  assert.equal(before, 1);
  assert.deepEqual(state.approvals.map(({ cardId }) => cardId), ['pending', 'second']);
});

test('waits for a late card renderer and fails clearly if no decision was saved', async (t) => {
  const { state, document } = approvalFixture(t, '<div data-approval-card="pending"><iframe></iframe></div>');
  await pollApproval(state);
  assert.equal(state.approvals.length, 0);
  await assert.rejects(finishApprovals(state), /harness did not record a decision/u);
  document.body.innerHTML = inline(approve);
  await pollApproval(state);
  assert.equal(state.approvals.length, 1);
  state.sleep = async () => {};
  state.hasReceipt = () => false;
  await assert.rejects(finishApprovals(state), /harness did not record a decision/u);
  state.hasReceipt = ({ cardId }) => cardId === pending.cardId;
  await finishApprovals(state);
});

test('an expired approval is a harness error before any decision can be sent', async (t) => {
  const { state } = approvalFixture(t, inline(approve));
  state.readPending = async () => ({ ...pending, expired: true });
  await assert.rejects(pollApproval(state), /approval expired before the harness answered/u);
  assert.deepEqual(state.approvals, []);
});

test('AINSEP accepts changed headings but still requires the scripted destination and action', async (t) => {
  const { page, document } = fixture(t, '<div data-approval-card="pending"><iframe></iframe></div>');
  page.evaluate = async () => pending;
  const frame = document.querySelector('iframe').contentDocument;
  const origin = 'http://localhost:9000';
  frame.body.innerHTML = `<section><h2>Review this request</h2><dl>
    <dt>Destination</dt><dd>${origin}/elsewhere</dd><dt>Action</dt><dd>Submit fixture form</dd></dl>
    <button data-mcpui-action="confirm">Proceed</button></section>`;
  const approvals = [];
  const control = ainsepTurnControl({ page, step: { browserApprovals: [
    { decision: 'confirm', route: '/form', includes: ['fixture form'] },
  ] }, approvals, since: 0, log() {}, browserFixture: { origin, companion: { duringTurn: () => false } } });
  const clicks = [];
  frame.querySelector('button').addEventListener('click', () => clicks.push('clicked'));
  await assert.rejects(control.poll(), /did not match the scripted fixture/u);
  assert.deepEqual(clicks, []);
  frame.querySelector('dd').textContent = origin + '/form';
  await control.poll();
  control.finish();
  assert.deepEqual(clicks, ['clicked']);
  const state = { autoApprove: false, approvals, controlled: control, approvalStart: 0, sleep: async () => {},
    hasReceipt: ({ kind }) => kind === 'denied' };
  await assert.rejects(finishApprovals(state), /did not record a decision/u);
});
