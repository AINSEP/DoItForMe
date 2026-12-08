import { bridge } from './drive.mjs';
import { fixtureURL } from './ainsep-mcp.mjs';

function ignoreDetachedApprovalFrame(error) {
  if (!(error instanceof Error) || !/detached|execution context was destroyed|cannot find context/iu.test(error.message)) throw error;
  return null;
}

// Keep the AINSEP-specific decision adapter here so shared eval card handling can replace it.
// A trusted click on the *identified* pending card goes through chat.approvals.recordDecision
// with the exchange ID from that card. Never guess an ID or click a generic Confirm button.
async function answerAinsepApproval({ page, browserFixture, expected, beforeApproval, pending }) {
  const cards = [];
  for (const frame of page.frames().slice(1)) {
    const element = await frame.frameElement().catch(ignoreDetachedApprovalFrame);
    if (await element?.evaluate((node, id) => node.closest('[data-approval-card]')?.getAttribute('data-approval-card') === id, pending.cardId).catch(ignoreDetachedApprovalFrame)) {
      cards.push(frame);
    }
  }
  if (!cards.length) return;
  if (cards.length !== 1) throw new Error('More than one renderer for the pending AINSEP approval. No decision was sent.');
  const frame = cards[0];
  const button = frame.locator(`button[data-mcpui-action="${expected.decision}"]`);
  if (await button.count() !== 1 || !await button.isEnabled()) return;
  const details = await frame.evaluate(() => {
    const rows = Object.fromEntries([...document.querySelectorAll('dl.mcpui-details dt')].map((node) =>
      [node.textContent.trim(), node.nextElementSibling?.textContent.trim()]));
    return { title: document.querySelector('h1')?.textContent.trim(), url: rows.Destination, action: rows.Action, review: rows.Review };
  });
  const calendar = expected.kind === 'fakeCalendar';
  const text = calendar ? details.review : details.action;
  const target = calendar ? details.title === 'Create on Google Calendar'
    : details.title === 'Approve this browser action?' && fixtureURL(details.url, browserFixture.origin) &&
      new URL(details.url).href === new URL(expected.route, browserFixture.origin).href;
  if (!target || !expected.includes.every((part) => text?.toLowerCase().includes(part.toLowerCase()))) {
    throw new Error('The pending approval did not match the scripted fixture destination and action. No decision was sent.');
  }
  if (expected.recordsBefore !== undefined && browserFixture.records.filter(({ kind }) => kind === (expected.recordKind ?? 'submit')).length !== expected.recordsBefore) {
    throw new Error('Fixture records changed before the approval was answered. No decision was sent.');
  }
  await beforeApproval?.(expected.checks);
  const latest = await bridge({ page, call: 'chat.approvals.readPending', confirmDialogs: false });
  if (latest?.cardId !== pending.cardId || latest.conversationId !== pending.conversationId) throw new Error('The approval changed while its preconditions were checked.');
  const buttonName = await button.textContent();
  const decisionAt = Date.now();
  await button.click({ timeout: 5_000 });
  return { ...pending, at: Date.now(), decisionAt, via: 'button', kind: expected.decision === 'confirm' ? 'approved' : 'denied',
    matched: true, button: buttonName.trim(), route: expected.route ?? 'fake Calendar', text };
}

export function ainsepTurnControl({ page, step, since, approvals, beforeApproval, forbidApproval, browserFixture, log }) {
  const script = step.browserApprovals ?? [];
  let decisions = 0;
  let actions = 0;
  let lastCard;
  let waiting;
  return {
    async poll() {
      if (await browserFixture.companion.duringTurn({ step, since: browserFixture.toReal?.(since) ?? since, done: actions })) actions++;
      const pending = await bridge({ page, call: 'chat.approvals.readPending', confirmDialogs: false });
      if (!pending || pending.cardId === lastCard) return false;
      if (forbidApproval) throw new Error('This turn expected no approval card. No decision was sent.');
      const expected = script[decisions];
      if (!expected) throw new Error('Unexpected approval in this AINSEP turn. No decision was sent.');
      waiting ??= Date.now();
      const record = await answerAinsepApproval({ page, browserFixture, expected, beforeApproval, pending });
      if (!record) {
        if (Date.now() - waiting > 10_000) throw new Error('The matching AINSEP approval control never appeared. No decision was sent.');
        return true;
      }
      approvals.push(record);
      log(`  ${record.kind}: ${record.route} | ${record.text.slice(0, 120)}`);
      decisions++;
      lastCard = pending.cardId;
      waiting = undefined;
      return true;
    },
    finish() {
      if (decisions !== script.length) throw new Error(`Received ${decisions}/${script.length} scripted AINSEP approvals.`);
      if (actions !== (step.ainsepActions?.length ?? 0)) throw new Error('The assistant did not reach all scripted AINSEP user actions.');
    },
  };
}
