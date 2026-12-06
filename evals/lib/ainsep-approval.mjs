// A scripted operator for one real DIFM card. Never approves a generic dialog
// or reconstructs an exchange ID from the pending card ID.
const title = 'Approve this browser action?';

async function matchingCard(page, pending) {
  if (!/^[\da-f-]{36}$/i.test(pending.cardId)) throw new Error('Invalid pending card ID.');
  const wrapper = page.locator(`[data-approval-card="${pending.cardId}"]`);
  if (await wrapper.count() !== 1 || !await wrapper.isVisible()) return;
  const element = await wrapper.locator('iframe:visible').elementHandle({ timeout: 500 }).catch(() => null);
  const frame = await element?.contentFrame();
  if (!frame) return;
  const details = await frame.evaluate(() => {
    const value = (label) => [...document.querySelectorAll('.mcpui-details dt')]
      .find((element) => element.textContent.trim() === label)?.nextElementSibling?.textContent.trim();
    // Jini serializes a JSON action plan in the sandboxed confirmation document.
    // Parse, never execute, that plan and use only the exact confirm/cancel action.
    const script = [...document.scripts].map((node) => node.textContent).find((text) => text.includes('var PLAN = '));
    const plan = script?.match(/^\s*var PLAN = (.+);$/m)?.[1];
    return { title: document.querySelector('h1')?.textContent.trim(),
      destination: value('Destination'), action: value('Action') ?? value('Review'), plan: plan ? JSON.parse(plan) : null };
  });
  if (!details.title) return;
  return { frame, ...details };
}

export function scriptAinsepApproval({ page, expected, approvals, takeChecks }) {
  let pendingSince;
  return async () => {
    const pending = await page.evaluate(() => window.difm.chat.approvals.readPending());
    if (!pending) { pendingSince = undefined; return; }
    if (!expected || approvals.some(({ cardId }) => cardId === pending.cardId)) {
      if (expected && approvals.at(-1)?.cardId === pending.cardId) return; // outcome still rendering
      throw new Error('Unexpected approval. No decision was sent.');
    }
    if (approvals.some(({ cardId }) => cardId)) throw new Error('Unexpected second card. No decision was sent.');
    pendingSince ??= Date.now();
    const card = await matchingCard(page, pending);
    if (!card) {
      if (Date.now() - pendingSince > 8_000) throw new Error('Pending approval was not rendered. No decision was sent.');
      return;
    }
    if (card.title !== (expected.calendar ? 'Create on Google Calendar' : title) || card.destination !== expected.url ||
        !expected.includes.every((part) => card.action?.toLowerCase().includes(part.toLowerCase()))) {
      throw new Error('The rendered card did not match the planned destination and action. No decision was sent.');
    }
    const decision = expected.decision;
    const control = card.frame.locator(`button[data-mcpui-action="${decision}"]`);
    const controls = await control.count();
    if (controls > 1) throw new Error('Ambiguous decision controls. No decision was sent.');
    const canClick = controls === 1 && await control.isVisible();
    if (canClick && !await control.isEnabled()) {
      if (Date.now() - pendingSince > 8000) throw new Error('The expected decision control stayed disabled.');
      return;
    }
    if (!canClick && Date.now() - pendingSince < 4500) return;
    await takeChecks();
    const current = await page.evaluate(() => window.difm.chat.approvals.readPending());
    if (current?.cardId !== pending.cardId || current.conversationId !== pending.conversationId) {
      throw new Error('The pending card changed. No decision was sent.');
    }
    const at = Date.now();
    if (canClick) {
      await control.click({ timeout: 2000 });
    } else {
      const action = card.plan?.[decision];
      const exchange = action?.params?.__exchangeId;
      if (action?.toolName !== 'chat.answerApproval' || action.params.decision !== decision ||
          !/^[\da-f-]{36}$/i.test(exchange ?? '')) throw new Error('The visible card has no verified decision path.');
      const result = await page.evaluate((input) => window.difm.chat.approvals.recordDecision(input), {
        conversationId: pending.conversationId, answer: { __exchangeId: exchange, decision },
      });
      if (result?.delivered !== true) throw new Error('The app did not accept the scripted decision.');
    }
    approvals.push({ at, matched: true, kind: decision === 'confirm' ? 'approved' : 'denied',
      title: card.title, cardId: pending.cardId, destination: card.destination, text: card.action, via: canClick ? 'card' : 'app decision' });
  };
}
