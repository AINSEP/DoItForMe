import { setTimeout as delay } from 'node:timers/promises';
import { cardAnswer, readPendingCard } from './approval-card.mjs';
import { catalogCleanupFailure } from './failure.mjs';
import { unexpectedApproval } from './attempt-errors.mjs';
import { safeDiagnostic } from './redact.mjs';

function matchesReview({ approvalText, approvalSingleTrashItem }, { reviewLines }) {
  if (!approvalSingleTrashItem) return true;
  return reviewLines?.some((line) => /^1 item will be permanently deleted\./.test(line)) &&
    reviewLines.filter((line) => line.includes(' · ')).length === 1 &&
    reviewLines.some((line) => line.startsWith(approvalText + ' · '));
}

function matches(options, card) {
  const { approvalTitle, approvalOrigin, approvalText } = options;
  const { title, destination, text, reviewText } = card;
  if (approvalTitle && title !== approvalTitle) return false;
  if (approvalOrigin && (!URL.canParse(destination) || new URL(destination).origin !== approvalOrigin)) return false;
  if (approvalText && !(text + ' ' + (reviewText ?? '')).toLowerCase().includes(approvalText.toLowerCase())) return false;
  return matchesReview(options, card);
}

function validate(state, card) {
  const { approvals } = state;
  if (matches(state, card)) return;
  approvals.push({ kind: 'unexpected', text: card.text.slice(0, 300) });
  throw unexpectedApproval(`Unexpected approval card: ${card.title ?? card.name}. No decision was sent for this card.`);
}

async function beforeDecision(state) {
  if (!state.handled && await state.beforeApproval?.() === false) throw new Error('The approval preconditions failed. No decision was sent.');
  if (state.duringApproval) {
    const { call, input } = state.duringApproval;
    await state.bridge({ page: state.page, call, input, confirmDialogs: false });
    state.duringApproval = undefined;
  }
}

const enabled = (control) => control.isEnabled({ timeout: 500 }).catch((error) => {
  console.warn(catalogCleanupFailure('check approval control', error));
  return false;
});

async function deliver(state, pending, answer) {
  const input = { conversationId: pending.conversationId, answer };
  const receipt = await state.bridge({ page: state.page, call: 'chat.approvals.recordDecision', input, confirmDialogs: false });
  if (!receipt?.delivered) throw new Error('The app did not accept the approval decision.');
  return 'bridge';
}

// The app can take the click before its receipt is saved. Wait about 2 s for it; never resend.
async function receiptArrives(state, pending) {
  if (!state.hasReceipt) return false;
  const pause = state.sleep ?? delay;
  for (let poll = 0; poll < 8; poll++) {
    if (await state.hasReceipt({ ...pending, kind: pending.kind ?? state.kind })) return true;
    await pause(250);
  }
  return Boolean(await state.hasReceipt({ ...pending, kind: pending.kind ?? state.kind }));
}

async function stillPending(state, pending) {
  const first = await state.readPending();
  return Boolean(first && (first.waiting ?? [first]).some(({ cardId, conversationId }) =>
    cardId === pending.cardId && conversationId === pending.conversationId));
}

const unresponsive = (cause) => new Error('The approval control did not respond to the click.', { cause });

export async function clickDecision(state, pending, control, fallback) {
  try {
    await control.click({ timeout: 5000 });
    return 'button';
  } catch (error) {
    // If the click already reached the app, let its persisted receipt prove the decision.
    if (!await stillPending(state, pending)) {
      if (await receiptArrives(state, pending)) return 'receipt';
      throw unresponsive(error);
    }
    if (!fallback || !await enabled(control)) throw unresponsive(error);
    return deliver(state, pending, fallback);
  }
}

async function answerCard(state, pending, { card, control, surfaces }, elapsed) {
  if (card) validate(state, card);
  // A disabled button can be in its built-in review dwell. Never route around it.
  const fallback = !state.uiOnly && !state.approvalSingleTrashItem && cardAnswer(card, state.decision);
  const clickable = control && await enabled(control);
  if (!clickable && !(elapsed && !control && fallback)) {
    if (!elapsed) return;
    throw new Error(`No usable decision control on ${card?.title ?? 'the pending approval card'}. Approval surfaces and button labels: ${JSON.stringify(surfaces)}`);
  }
  await beforeDecision(state);
  if (!await stillPending(state, pending)) return;
  await recordDecision(state, pending, card, clickable && control, fallback);
}

async function recordDecision(state, pending, card, control, fallback) {
  const { kind, decision } = state;
  const button = control ? (await control.getAttribute('aria-label', { timeout: 500 }) ?? await control.innerText({ timeout: 500 })).trim() : decision;
  const decisionAt = state.civilNow();
  const via = control ? await clickDecision(state, pending, control, fallback) : await deliver(state, pending, fallback);
  state.log(`  ${kind} via ${via}: ${safeDiagnostic(button, 80)} | ${safeDiagnostic(card.text, 120)}`);
  state.approvals.push({ ...pending, kind, matched: true, button, text: card.text.slice(0, 300), via, decisionAt });
  state.waiting.answered = { ...pending, kind };
  state.handled = true;
}

async function reveal(state, pending, surfaces) {
  if (surfaces.length || state.waiting.opened || (state.autoApprove === false && !state.interrupt)) return false;
  const { page } = state;
  const link = page.getByRole('link').and(page.locator(`a[href$="&approval=${pending.cardId}"]`)).first();
  if (!await link.isVisible()) return false;
  await link.click({ timeout: 1500 });
  Object.assign(state.waiting, { opened: true, since: Date.now(), polls: 0 });
  return true;
}

async function pendingCard(state, pending) {
  const { page, approvals } = state;
  const cards = state.cards ??= new Map();
  if (!cards.has(pending.cardId)) cards.set(pending.cardId, { id: pending.cardId, since: Date.now(), polls: 0 });
  state.waiting = cards.get(pending.cardId);
  const waiting = state.waiting;
  if (pending.expired && !waiting.answered && state.autoApprove !== false) {
    throw new Error('A pending approval expired before the harness answered it.');
  }
  const elapsed = ++waiting.polls >= 3 && Date.now() - waiting.since >= 5000;
  const found = await readPendingCard(page, pending.cardId, state.decision);
  if (await reveal(state, pending, found.surfaces)) return true;
  const { card } = found;
  waiting.title = card?.title ?? waiting.title;
  if (state.interrupt && card) return interruptTurn(state, pending, card);
  if (state.autoApprove === false) return showCard(approvals, pending, waiting, card);
  if (!waiting.answered && !pending.expired) await answerCard(state, pending, found, elapsed);
}

function showCard(approvals, pending, waiting, card) {
  if (card && !waiting.shown) approvals.push({ kind: 'shown', text: card.text.slice(0, 300), cardId: pending.cardId });
  if (card) waiting.shown = true;
}

async function interruptTurn(state, pending, card) {
  const { page, approvals } = state;
  validate(state, card);
  await beforeDecision(state);
  await page.locator('button.jini-composer-send--stop:visible').first().click({ timeout: 5000 });
  approvals.push({ kind: 'interrupted', matched: true, cardId: pending.cardId, text: card.text.slice(0, 300) });
  state.interrupted = true;
}

function forbid(state) {
  if (state.forbidApproval) throw unexpectedApproval('This turn expected no approval card. No decision was sent.');
}

async function legacy(state) {
  const { approvals, autoApprove } = state;
  const buttons = await state.buttons();
  if (buttons.length) forbid(state);
  if (autoApprove === false) {
    for (const b of buttons) approvals.push({ kind: 'shown', button: b.name, text: b.text });
    return false;
  }
  for (const b of buttons) {
    validate(state, b);
    await beforeDecision(state);
    await b.locator.click({ timeout: 5000 });
    state.handled = true;
    approvals.push({ kind: state.kind, matched: true, button: b.name, text: b.text });
  }
  if (buttons.length) return true;
  return legacyDialog(state);
}

async function legacyDialog(state) {
  const { page, approvals, autoApprove, approvalOrigin, approvalTitle, approvalText } = state;
  if (approvalOrigin || approvalTitle || approvalText || autoApprove !== true || state.forbidApproval) return false;
  if (!await state.confirmAppDialog({ page })) return false;
  approvals.push({ kind: 'approved', button: 'confirm dialog', text: 'app confirmation dialog' });
  state.log('  approve: app confirmation dialog');
  return true;
}

export async function pollApproval(state) {
  if (state.controlled) return state.controlled.poll();
  if (state.secret && await state.fillPassword(state)) {
    state.approvals.push({ kind: 'password', text: 'secure login card filled with fake values' });
    return true;
  }
  const pending = await state.readPending();
  if (pending?.cardId) {
    forbid(state);
    const notices = pending.waiting?.length ? pending.waiting : [pending];
    for (const notice of notices) {
      if (await pendingCard(state, notice) || state.interrupted) break;
    }
    return true;
  }
  state.waiting = undefined;
  return legacy(state);
}

/** Refuse to grade downstream effects when a required decision was never saved. */
export async function finishApprovals(state) {
  if ((state.autoApprove === false && !state.controlled) || state.interrupted) return;
  const answeredByScript = state.controlled
    ? state.approvals.slice(state.approvalStart).filter(({ cardId }) => cardId).map((answered) => ({ title: undefined, answered }))
    : [];
  const cards = state.cards?.values() ?? answeredByScript;
  for (const { title, answered } of cards) {
    if (!answered || (state.hasReceipt && !await receiptArrives(state, answered))) {
      const label = title ? ` “${safeDiagnostic(title, 80)}”` : '';
      throw new Error(`Approval harness did not record a decision for the pending card${label}.`);
    }
  }
}
