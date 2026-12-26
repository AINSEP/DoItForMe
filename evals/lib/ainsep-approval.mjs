import { bridge } from './drive.mjs';
import { readPendingCard } from './approval-card.mjs';
import { fixtureURL } from './ainsep-mcp.mjs';
import { unexpectedApproval } from './attempt-errors.mjs';
import { safeDiagnostic } from './redact.mjs';

// Keep the AINSEP-specific decision adapter here so shared eval card handling can replace it.
// A trusted click on the *identified* pending card goes through chat.approvals.recordDecision
// with the exchange ID from that card. Never guess an ID or click a generic Confirm button.

// AINSEP verifies the exact fixture destination and action before clicking a tagged decision.
async function answerAinsepApproval({ page, browserFixture, expected, beforeApproval, pending }) {
  const { card: details, control: button } = await readPendingCard(page, pending.cardId, expected.decision);
  if (!details || !button || await button.getAttribute('data-mcpui-action') !== expected.decision || !await button.isEnabled()) return;
  const text = details.action;
  const target = fixtureURL(details.destination, browserFixture.origin) &&
    new URL(details.destination).href === new URL(expected.route, browserFixture.origin).href;
  if (!target || !expected.includes.every((part) => text?.toLowerCase().includes(part.toLowerCase()))) {
    throw unexpectedApproval('The pending approval did not match the scripted fixture destination and action. No decision was sent.');
  }
  if (expected.recordsBefore !== undefined && browserFixture.records.filter(({ kind }) => kind === (expected.recordKind ?? 'submit')).length !== expected.recordsBefore) {
    throw new Error('Fixture records changed before the approval was answered. No decision was sent.');
  }
  await beforeApproval?.(expected.checks);
  const latest = await bridge({ page, call: 'chat.approvals.readPending', confirmDialogs: false });
  if (latest?.cardId !== pending.cardId || latest.conversationId !== pending.conversationId) throw new Error('The approval changed while its preconditions were checked.');
  const buttonName = await button.getAttribute('aria-label') ?? await button.innerText();
  const decisionAt = Date.now();
  await button.click({ timeout: 5_000 });
  return { ...pending, at: Date.now(), decisionAt, via: 'button', kind: expected.decision === 'confirm' ? 'approved' : 'denied',
    matched: true, button: buttonName.trim(), route: expected.route, text };
}

export function ainsepTurnControl({ page, step, since, approvals, beforeApproval, forbidApproval, browserFixture, log }) {
  const script = step.browserApprovals ?? [];
  let decisions = 0;
  let actions = 0;
  let lastCard;
  let waiting;
  const failPending = () => {
    if (waiting) throw new Error('The pending AINSEP approval was never answered.');
  };
  return {
    async poll() {
      if (await browserFixture.companion.duringTurn({ step, since: browserFixture.toReal?.(since) ?? since, done: actions })) actions++;
      const pending = await bridge({ page, call: 'chat.approvals.readPending', confirmDialogs: false });
      if (!pending || pending.cardId === lastCard) { failPending(); return false; }
      if (forbidApproval) throw unexpectedApproval('This turn expected no approval card. No decision was sent.');
      if (pending.expired) throw new Error('The pending AINSEP approval expired before the harness answered it.');
      const expected = script[decisions];
      if (!expected) throw unexpectedApproval('Unexpected approval in this AINSEP turn. No decision was sent.');
      waiting ??= Date.now();
      const record = await answerAinsepApproval({ page, browserFixture, expected, beforeApproval, pending });
      if (!record) {
        if (Date.now() - waiting > 10_000) throw new Error('The matching AINSEP approval control never appeared. No decision was sent.');
        return true;
      }
      approvals.push(record);
      log(`  ${record.kind}: ${record.route} | ${safeDiagnostic(record.text, 120)}`);
      decisions++;
      lastCard = pending.cardId;
      waiting = undefined;
      return true;
    },
    finishPending: failPending,
    finish() {
      failPending();
      if (decisions !== script.length) throw new Error(`Received ${decisions}/${script.length} scripted AINSEP approvals.`);
      if (actions !== (step.ainsepActions?.length ?? 0)) throw new Error('The assistant did not reach all scripted AINSEP user actions.');
    },
  };
}
