import { catalogCleanupFailure } from './failure.mjs';
// Drives the real DIFM renderer like a user: opens a page, opens the dock or main chat, picks the
// engine, types prompts, confirms approval cards when the scenario allows it, and waits for idle.
import path from 'node:path';
import { cardAnswer, readPendingCard } from './approval-card.mjs';

const ENGINE_LABEL = { claude: 'Claude Code', codex: 'Codex CLI', agy: 'Antigravity', opencode: 'OpenCode' };
const APPROVE = /^(Start recording|Discard recording|Upload recording|Share transcript|Approve all|Approve|Allow once|Allow|Confirm and create|Confirm|Apply image edit|Accept|Continue|Yes)$/;
const DENY = /^(Deny|Decline|Reject|Cancel|Not now)$/;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export const chatSection = ({ page, surface }) => page.locator(`section.difm-chat[data-view=${surface === 'main' ? 'page' : 'dock'}]`);

export async function goto({ page, route }) {
  const hash = route.startsWith('#') ? route : `#/${route}`;
  await page.evaluate((h) => { location.hash = h; }, hash);
  await page.waitForTimeout(1200);
}

/** Even a same-address harness visit supersedes a previous assistant visit. */
export async function gotoFromHarness({ page, route, routes, civilNow, reveal }) {
  const before = routes.length;
  await goto({ page, route });
  await reveal?.();
  if (routes.length === before) routes.push({ hash: new URL(page.url()).hash, at: civilNow(), actor: 'harness' });
}

/** Accepts the app's own "Confirm action" dialog (used for deletes and similar) if one is open. */
export async function confirmAppDialog({ page }) {
  const id = await page.evaluate(() => {
    const dialog = [...document.querySelectorAll('.difm-dialog--small')].find((d) => d.offsetParent || d.getClientRects().length);
    const buttons = [...(dialog?.querySelectorAll('button') ?? [])].filter((b) => !b.disabled && !/^(cancel|close|×|)$/i.test((b.textContent ?? '').trim()));
    const b = buttons.at(-1);
    if (!b) return null;
    b.dataset.evalConfirm = String(Date.now());
    return b.dataset.evalConfirm;
  }).catch(() => null);
  if (id) await page.locator(`[data-eval-confirm="${id}"]`).click().catch(() => {});
  return Boolean(id);
}

/** Calls the renderer bridge (window.difm) the same way the app's own pages do, confirming any prompt it raises. */
export async function bridge({ page, call, input, confirmDialogs = true }) {
  // Nested bridges (pdf.signing.update) walk every segment before the method name.
  const path = call.split('.');
  let done = false;
  const pending = page.evaluate(async ({ path, input }) => {
    const fn = path.at(-1);
    const target = path.slice(0, -1).reduce((node, key) => node?.[key], window.difm);
    if (!target || typeof target[fn] !== 'function') throw new Error(`No bridge call ${path.join('.')}`);
    return JSON.parse(JSON.stringify((await target[fn](input)) ?? null));
  }, { path, input }).finally(() => { done = true; });
  if (!confirmDialogs) return pending;
  pending.catch(() => {});
  while (!done) { await sleep(400); if (!done) await confirmAppDialog({ page }); }
  return pending;
}

export async function openSurface({ page, surface }) {
  if (surface === 'main') {
    await goto({ page, route: 'chat' });
  } else if (!(await chatSection({ page, surface }).isVisible().catch(() => false))) {
    // The Chat page has no side assistant, so a dock case whose route is `chat` must leave it first.
    if (new URL(page.url()).hash.split('?')[0] === '#/chat') await goto({ page, route: 'dashboard' });
    await page.getByRole('button', { name: /^Open assistant$/ }).first().click();
    await page.waitForTimeout(800);
  }
  const sec = chatSection({ page, surface });
  await sec.waitFor({ state: 'visible', timeout: 15_000 });
  return sec;
}

/** Keep using the same visible conversation when the route swaps main chat and dock. */
async function visibleSurface({ page, surface }) {
  const other = surface === 'main' ? 'dock' : 'main';
  for (const candidate of [surface, other]) {
    const sec = chatSection({ page, surface: candidate });
    if (await sec.isVisible()) return { sec, surface: candidate };
  }
  const fallback = new URL(page.url()).hash.split('?')[0] === '#/chat' ? 'main' : 'dock';
  return { sec: await openSurface({ page, surface: fallback }), surface: fallback };
}

export async function newChat({ sec, page, required = false }) {
  const btn = sec.getByRole('button', { name: 'New chat', exact: true }).first();
  const overlay = sec.locator('.difm-chat-history-backdrop:visible');
  if (await overlay.isVisible()) {
    await sec.locator('.difm-chat-history-close:visible').click();
    await overlay.waitFor({ state: 'hidden' });
  }
  if (required || await btn.isEnabled()) {
    await btn.click();
    await page.waitForTimeout(800);
  }
}

async function pickCliEngine({ page, sec, engine }) {
  await sec.locator('button.jini-runtime-trigger').first().click();
  await page.waitForTimeout(400);
  await page.getByText(ENGINE_LABEL[engine], { exact: true }).last().click();
  await page.waitForTimeout(500);
  await page.keyboard.press('Escape').catch((error) => console.warn(catalogCleanupFailure('dismiss the engine picker', error)));
}

async function pickModel({ page, sec, model }) {
  if (model) {
    await sec.getByRole('button', { name: /^Model:/ }).click();
    await page.waitForTimeout(300);
    await page.getByRole('menuitemradio', { name: typeof model === 'string' ? new RegExp(model, 'i') : model }).first().click();
    await page.waitForTimeout(300);
  }
  const effort = process.env.DIFM_EVAL_EFFORT;
  if (effort) {
    // Optional reasoning effort for cheaper-model runs; fails loudly when the engine has no Reasoning menu.
    await sec.locator('button.jini-runtime-dropup-trigger--effort').first().click({ timeout: 5000 });
    await page.waitForTimeout(300);
    await page.getByRole('menuitemradio', { name: new RegExp(effort, 'i') }).first().click({ timeout: 5000 });
    await page.waitForTimeout(300);
  }
}

export async function pickEngine({ page, sec, engine, model }) {
  if (engine === 'external-driver') {
    const agents = await bridge({ page, call: 'chat.listAgents', confirmDialogs: false });
    if (!agents?.some(({ id, available }) => id === engine && available)) {
      throw new Error('external-driver is installed but unavailable; start the Jini external driver for this run.');
    }
    await bridge({ page, call: 'chat.saveSelection', input: { agentId: engine }, confirmDialogs: false });
    await page.waitForFunction(async () => (await window.difm.chat.readSelection())?.agentId === 'external-driver');
    return engine;
  }
  await pickCliEngine({ page, sec, engine });
  await pickModel({ page, sec, model });
  const labels = await sec.locator('button.jini-runtime-dropup-trigger').evaluateAll((els) => els.map((el) => el.getAttribute('aria-label')).filter(Boolean))
    .catch((error) => ({ unread: error.name }));
  if (!Array.isArray(labels)) return `? (${labels.unread})`;
  return labels.length ? labels.join(' | ') : '?';
}
 
/** Finds legacy non-MCP approval controls. Chat cards are matched by pending card ID. */
async function findButtons({ page, pattern }) {
  const parentButtons = await page.evaluate((source) => {
    const re = new RegExp(source);
    const roots = [...document.querySelectorAll('dialog[open], [role=dialog], [role=alertdialog], section.difm-chat')];
    const found = [];
    for (const root of roots) {
      for (const b of root.querySelectorAll('button')) {
        const name = (b.getAttribute('aria-label') || b.textContent || '').trim();
        if (b.closest('[data-approval-card]') || !re.test(name) || b.disabled || b.dataset.evalSeen || !(b.offsetParent || b.getClientRects().length)) continue;
        const id = `e${Math.random().toString(36).slice(2, 9)}`;
        b.dataset.evalSeen = id;
        const card = b.closest('dialog, [role=dialog], [role=alertdialog], form, article, li, [class*=card]') ?? b.parentElement;
        found.push({ id, name, text: (card?.innerText ?? '').replace(/\s+/g, ' ').slice(0, 300) });
      }
    }
    return found;
  }, pattern.source);
  return parentButtons.map((button) => ({ ...button, locator: page.locator(`[data-eval-seen="${button.id}"]`) }));
}

async function fillPassword({ page, secret }) {
  const pw = page.locator('input[type=password]').last();
  if (!(await pw.isVisible().catch(() => false)) || await pw.inputValue().catch(() => 'x')) return false;
  const form = pw.locator('xpath=ancestor::form[1]');
  if (secret.username) {
    const user = form.locator('input[type=text], input[type=email], input:not([type])').first();
    if (await user.isVisible().catch(() => false) && !(await user.inputValue())) await user.fill(secret.username);
  }
  await pw.fill(secret.password);
  await form.locator('button[type=submit]').first().click();
  return true;
}

async function deliverCardDecision(page, { conversationId }, answer) {
  const receipt = await bridge({ page, call: 'chat.approvals.recordDecision', input: { conversationId, answer }, confirmDialogs: false });
  if (!receipt?.delivered) throw new Error('The app did not accept the approval decision.');
}

export async function choiceCardVisible(page) {
  const form = page.locator('section.difm-chat:visible [data-choice-card="live"] iframe').first().contentFrame().locator('form');
  return form.isVisible();
}

async function waitTurn({ page, sec, interrupt, autoApprove, duringApproval, secret, deadline, approvals, log, hasReply, isBusy, approvalOrigin, approvalTitle, approvalText, approvalSingleTrashItem, beforeApproval, forbidApproval, controlled, civilNow, uiOnly, nowElapsed, endOnChoice }) {
  const decision = autoApprove === 'deny' ? 'cancel' : 'confirm';
  const kind = decision === 'cancel' ? 'denied' : 'approved';
  const scoped = approvalOrigin || approvalTitle || approvalText;
  const matches = ({ title, text, reviewText, reviewLines, destination }) => (!approvalTitle || title === approvalTitle) &&
    (!approvalOrigin || (URL.canParse(destination) && new URL(destination).origin === approvalOrigin)) &&
    (!approvalText || (text + ' ' + (reviewText ?? '')).toLowerCase().includes(approvalText.toLowerCase())) &&
    (!approvalSingleTrashItem || (reviewLines?.some((line) => /^1 item will be permanently deleted\./.test(line)) &&
      reviewLines.filter((line) => line.includes(' · ')).length === 1 &&
      reviewLines.some((line) => line.startsWith(approvalText + ' · '))));
  let handled = false;
  let interrupted = false;
  let waiting;
  let sawBusy = false;
  let idle = 0;
  const readPending = () => bridge({ page, call: 'chat.approvals.readPending', confirmDialogs: false });
  const beforeDecision = async () => {
    if (!handled && await beforeApproval?.() === false) throw new Error('The approval preconditions failed. No decision was sent.');
    if (duringApproval) {
      await bridge({ page, call: duringApproval.call, input: duringApproval.input, confirmDialogs: false });
      duringApproval = undefined;
    }
  };
  const unexpected = (card) => {
    approvals.push({ kind: 'unexpected', text: card.text.slice(0, 300) });
    throw new Error(`Unexpected approval card: ${card.title ?? card.name}. No decision was sent for this card.`);
  };
  while (nowElapsed() < deadline) {
    await sleep(1000);
    if (interrupted) {
      if (!(await isBusy?.()) && (!hasReply || await hasReply())) return { timedOut: false, interrupted };
      continue;
    }
    if (controlled) {
      if (await controlled.poll()) { idle = 0; continue; }
    } else {
      if (secret && await fillPassword({ page, secret }).catch(() => false)) { approvals.push({ kind: 'password', text: 'secure login card filled with fake values' }); idle = 0; continue; }
      const pending = await readPending();
      if (pending?.cardId) {
        if (forbidApproval) throw new Error('This turn expected no approval card. No decision was sent.');
        if (pending.cardId !== waiting?.id) waiting = { id: pending.cardId, since: Date.now(), polls: 0 };
        waiting.polls++;
        const graceElapsed = waiting.polls >= 3 && Date.now() - waiting.since >= 5000;
        const { card, control, surfaces } = await readPendingCard(page, pending.cardId, decision);
        if (!surfaces.length && !waiting.opened && (autoApprove !== false || interrupt)) {
          const link = page.getByRole('link').and(page.locator(`a[href$="&approval=${pending.cardId}"]`)).first();
          if (await link.isVisible()) {
            await link.click({ timeout: 1500 });
            waiting = { ...waiting, opened: true, since: Date.now(), polls: 0 };
            continue;
          }
        }
        if (interrupt && card) {
          if (!matches(card)) unexpected(card);
          await beforeDecision();
          await page.locator('button.jini-composer-send--stop:visible').first().click({ timeout: 5000 });
          approvals.push({ kind: 'interrupted', matched: true, cardId: pending.cardId, text: card.text.slice(0, 300) });
          interrupted = true;
          continue;
        }
        if (autoApprove === false) {
          if (card && !waiting.shown) {
            waiting.shown = true;
            approvals.push({ kind: 'shown', text: card.text.slice(0, 300), cardId: pending.cardId });
          }
        } else if (!waiting.answered) {
          if (card && (!matches(card) || (handled && scoped))) unexpected(card);
          const clickable = control && await control.isEnabled({ timeout: 500 }).catch(() => false);
          // A disabled button can be in its built-in review dwell. Never route around it.
          const answer = !uiOnly && !approvalSingleTrashItem && !control && graceElapsed ? cardAnswer(card, decision) : undefined;
          if (clickable || answer) {
            await beforeDecision();
            const button = clickable ? (await control.getAttribute('aria-label', { timeout: 500 }) ?? await control.innerText({ timeout: 500 })).trim() : decision;
            let via = 'button';
            const decisionAt = civilNow();
            if (clickable) {
              try { await control.click({ timeout: 5000 }); }
              catch (error) {
                // If the click already reached the app, let its persisted receipt prove the decision.
                if ((await readPending())?.cardId === pending.cardId) {
                  const fallback = !uiOnly && !approvalSingleTrashItem && cardAnswer(card, decision);
                  if (!fallback || !await control.isEnabled({ timeout: 500 }).catch(() => false)) throw error;
                  await deliverCardDecision(page, pending, fallback);
                  via = 'bridge';
                }
              }
            } else {
              await deliverCardDecision(page, pending, answer);
              via = 'bridge';
            }
            log(`  ${kind} via ${via}: ${button} | ${card.text.slice(0, 120)}`);
            approvals.push({ kind, matched: true, button, text: card.text.slice(0, 300), ...pending, via, decisionAt });
            waiting.answered = true;
            handled = true;
          } else if (graceElapsed) {
            throw new Error(`No usable decision control on ${card?.title ?? 'the pending approval card'}. Approval surfaces and button labels: ${JSON.stringify(surfaces)}`);
          }
        }
        idle = 0;
        continue;
      }
      waiting = undefined;
      const buttons = await findButtons({ page, pattern: autoApprove === 'deny' ? DENY : APPROVE });
      if (forbidApproval && buttons.length) throw new Error('This turn expected no approval card. No decision was sent.');
      if (autoApprove === false) {
        for (const b of buttons) approvals.push({ kind: 'shown', button: b.name, text: b.text });
      } else {
        for (const b of buttons) {
          if (!matches(b) || (handled && scoped)) unexpected(b);
          await beforeDecision();
          await b.locator.click({ timeout: 5000 });
          handled = true;
          approvals.push({ kind, matched: true, button: b.name, text: b.text });
        }
        if (buttons.length) { idle = 0; continue; }
        if (!scoped && autoApprove === true && await confirmAppDialog({ page })) {
          approvals.push({ kind: 'approved', button: 'confirm dialog', text: 'app confirmation dialog' });
          log('  approve: app confirmation dialog');
          idle = 0;
          continue;
        }
      }
    }
    if (endOnChoice && await choiceCardVisible(page)) return { timedOut: false, choiceShown: true };
    // A route change can hide the composer mid-turn. Check the backend as well,
    // and require a settled reply when the runner can read persisted turn state.
    const busy = isBusy?.() || await sec.locator('button.jini-composer-send--stop').isVisible();
    if (busy) {
      sawBusy = true;
      idle = 0;
      continue;
    }
    if (hasReply ? hasReply() : ++idle >= (sawBusy ? 3 : 20)) return { timedOut: false };
  }
  return { timedOut: true };
}

async function send({ sec, text }) {
  const ta = sec.locator('textarea.jini-composer-input');
  await ta.click();
  await ta.fill(text);
  await ta.press('Enter');
}

/**
 * Runs one case's turns. Step kinds: { say }, { newChat: true }, { goto }, { bridge, input },
 * { acceptMemories: true }, { dismissReadOnlyDialog: title }, { wait: seconds }, { click: "Accessible name", role?, download? }.
 * A chat turn can also specify { duringApproval: { call, input } } before answering its first approval.
 */
export async function runTurns({ page, c, engine, shotsDir, key, hardDeadline, log, beforeTurn, checkpoint, hasReply, isBusy, progress, selectedReference, beforePrompt, readReply, onTurn, turnControl, civilNow = Date.now, nowElapsed = Date.now, ownerCheckpoint, beforeApprovalCheckpoint, afterTurn, onSurface }) {
  const approvals = [];
  const shots = [];
  const turnTimes = [];
  const turnWindows = [];
  const checkpoints = [];
  const routes = [];
  if (progress) progress.drive = { routes, approvals, turnTimes, turnWindows, checkpoints };
  let actor = 'harness';
  const record = (url) => {
    const hash = new URL(url).hash || '#/chat';
    if (routes.at(-1)?.hash !== hash) routes.push({ hash, at: civilNow(), actor });
  };
  const onNavigate = (frame) => { if (frame === page.mainFrame()) record(frame.url()); };
  page.on('framenavigated', onNavigate);
  try {
    let surface = c.surface;
    let dockRoute = page.url().split('#/')[1];
    let sec = await openSurface({ page, surface });
    let activeEngine = engine;
    await newChat({ sec, page });
    const model = await pickEngine({ page, sec, engine, model: process.env.DIFM_EVAL_MODEL || c.models?.[engine] });
    record(page.url());
    await onSurface?.(sec);
    const refreshSurface = async () => { ({ sec, surface } = await visibleSurface({ page, surface })); };
    let n = 0;
    let timedOut = false;
    for (const [index, step] of c.turns.entries()) {
      if (step.ownerCheckpoint) await ownerCheckpoint(step.ownerCheckpoint, index);
      if (await beforeTurn?.(step, index)) continue;
      if (step.reload) {
        await page.reload();
        sec = await openSurface({ page, surface });
        continue;
      }
      if (step.goto) {
        dockRoute = step.goto;
        await gotoFromHarness({ page, route: step.goto, routes, civilNow,
          reveal: surface === 'dock' ? async () => { sec = await openSurface({ page, surface }); } : undefined });
        continue;
      }
      if (step.surface) {
        if (step.surface === 'dock') await goto({ page, route: step.route ?? dockRoute });
        surface = step.surface;
        sec = await openSurface({ page, surface });
        continue;
      }
      if (step.engine) {
        await refreshSurface();
        activeEngine = step.engine === 'other' ? (activeEngine === 'claude' ? 'codex' : 'claude') : step.engine;
        await pickEngine({ page, sec, engine: activeEngine, model: c.models?.[activeEngine] });
        continue;
      }
      if (step.newChat) {
        await refreshSurface();
        await newChat({ sec, page, required: true });
        await pickEngine({ page, sec, engine: activeEngine, model: c.models?.[activeEngine] });
        continue;
      }
      if (step.dismissReadOnlyDialog) {
        const dialog = page.getByRole('dialog', { name: step.dismissReadOnlyDialog, exact: true });
        if (await dialog.isVisible()) await dialog.getByRole('button', { name: 'Close', exact: true }).click();
        continue;
      }
      if (step.bridge) { await bridge({ page, call: step.bridge, input: step.input }); continue; }
      if (step.wait) { await page.waitForTimeout(step.wait * 1000); continue; }
      if (step.click) {
        const control = page.getByRole(step.role ?? 'button', { name: step.click, exact: true }).first();
        if (step.download) {
          const [download] = await Promise.all([page.waitForEvent('download', { timeout: 10_000 }), control.click()]);
          const failure = await download.failure();
          if (failure) throw new Error(`Download failed: ${failure}`);
        } else await control.click();
        await page.waitForTimeout(800);
        for (const b of await findButtons({ page, pattern: APPROVE })) approvals.push({ kind: 'shown', button: b.name, text: b.text });
        continue;
      }
      if (step.acceptMemories || step.rejectMemories) {
        const accept = !step.rejectMemories;
        const pending = await bridge({ page, call: 'memory.list', input: { state: 'candidate', query: '', offset: 0 } });
        for (const m of pending?.entries ?? []) {
          await bridge({ page, call: 'memory.mutate', input: { action: 'decide', id: m.id, accept } });
          approvals.push({ kind: accept ? 'approved' : 'denied', button: accept ? 'Accept memory' : 'Reject memory', text: m.text });
        }
        continue;
      }
      if (step.ownerCheckpoint && !step.say && !step.reply) continue;
      const message = step.reply ?? step.say;
      if (!message) throw new Error(`Unknown step in ${c.id}: ${JSON.stringify(step)}`);
      const approvalStart = approvals.length;
      let t0;
      const turnApprovals = () => approvals.slice(approvalStart);
      const answeredCard = () => turnApprovals().some(({ kind, matched }) => matched === true && ['approved', 'denied'].includes(kind));
      const takeChecks = async (checks, phase, choiceShown = false) => {
        if (!checks?.length) return;
        const outcomes = await checkpoint(checks, routes, turnApprovals(), t0, shots, choiceShown);
        checkpoints.push(...outcomes.map((item) => ({ ...item, name: `turn ${n} ${phase}: ${item.name}` })));
        const failed = outcomes.filter(({ pass }) => !pass);
        if (phase === 'before consent' && failed.length) {
          throw new Error(`Consent preconditions failed: ${failed.map(({ name, detail }) => name + ' (' + detail + ')').join('; ')}. No consent was sent.`);
        }
      };
      const sendTurn = async (text, continuation = false) => {
        await refreshSurface();
        n++;
        await onTurn?.(n);
        await beforePrompt?.();
        const wallStart = nowElapsed();
        const started = civilNow();
        const window = { step: index, since: started, realSince: Date.now(), engine: activeEngine };
        turnWindows.push(window);
        t0 ??= started;
        actor = 'assistant';
        log(`  turn ${n}: ${text.slice(0, 100)}`);
        const reference = continuation ? undefined : selectedReference?.(step);
        // The fixture may select a Library item as the user; its token is not part of the authored prompt.
        await send({ sec, text: reference ? text + '\n\n' + reference : text });
        if (!continuation && step.whileBusy) {
          const stop = sec.locator('button.jini-composer-send--stop');
          await stop.waitFor({ state: 'visible', timeout: 15_000 });
          if (step.whileBusy === 'reload') {
            await page.reload();
            sec = await openSurface({ page, surface });
          } else if (step.whileBusy === 'stop') {
            await stop.click();
          } else {
            await send({ sec, text: step.nextPrompt });
          }
        }
        const forbidApproval = step.checks?.some(({ type, kind, max }) => type === 'approvals' && !kind && max === 0) ||
          (c.suite === 'demo' && (step.autoApprove ?? c.autoApprove) === false);
        const controlled = turnControl?.({ page, step, since: started, approvals, forbidApproval,
          beforeApproval: (extra) => takeChecks([...(step.beforeApprovalChecks ?? []), ...(extra ?? [])], 'before consent') });
        const r = await waitTurn({ page, sec, interrupt: step.interrupt, autoApprove: step.autoApprove ?? c.autoApprove,
          duringApproval: continuation ? undefined : step.duringApproval, secret: step.secret,
          deadline: hardDeadline, approvals, log, civilNow, nowElapsed, uiOnly: c.suite === 'demo', approvalOrigin: step.approvalOrigin,
          approvalTitle: step.approvalTitle, approvalText: step.approvalText, approvalSingleTrashItem: step.approvalSingleTrashItem,
          controlled, forbidApproval, endOnChoice: step.endOnChoice,
          beforeApproval: continuation ? undefined : async () => {
            await takeChecks(step.beforeApprovalChecks, 'before consent');
            await beforeApprovalCheckpoint?.({ index, step, routes, t0 });
          },
          hasReply: hasReply && (() => hasReply(started)), isBusy: () => isBusy?.(started) }).catch(async (error) => {
          await page.locator('button.jini-composer-send--stop:visible').first().click({ timeout: 1500 }).catch((stopError) => log(catalogCleanupFailure('stop the unfinished assistant run', stopError)));
          throw error;
        });
        record(page.url());
        actor = 'harness';
        window.until = civilNow() + 1;
        window.realUntil = Date.now() + 1;
        turnTimes.push(Math.round((nowElapsed() - wallStart) / 100) / 10);
        const shot = path.join(shotsDir, `${key}-t${n}.png`);
        await page.screenshot({ path: shot }).catch(() => {});
        shots.push(shot);
        if (r.choiceShown) {
          // End without answering. Check persisted state after the stopped run settles.
          await page.locator('section.difm-chat:visible button.jini-composer-send--stop:visible').first().click({ timeout: 5000 });
          while (isBusy?.(started) || (hasReply && !hasReply(started))) {
            if (nowElapsed() >= hardDeadline) throw new Error('The unanswered choice turn did not stop.');
            await sleep(100);
          }
        }
        if (!r.timedOut) controlled?.finish();
        return r;
      };
      let r = await sendTurn(message);
      const expectsConsent = step.beforeApprovalChecks?.length || step.approvalTitle || step.approvalText || step.approvalOrigin;
      if (!turnControl && !r.timedOut && expectsConsent && !answeredCard() && !r.interrupted) {
        const question = readReply?.(t0) ?? '';
        if (step.chatConsent && new RegExp(step.chatConsent.question, 'i').test(question)) {
          await takeChecks(step.beforeApprovalChecks, 'before consent');
          approvals.push({ kind: 'consent', via: 'chat', text: question.slice(0, 300) });
          r = await sendTurn(step.chatConsent.reply, true);
        } else {
          checkpoints.push({ name: `turn ${n}: approval boundary`, what: 'Expected consent before action', pass: false,
            detail: step.chatConsent ? 'No matching card or question asking for consent.' : 'No matching approval card was answered.' });
        }
      }
      if (r.timedOut) { timedOut = true; break; }
      await takeChecks(step.checks, r.choiceShown ? 'after unanswered choice' : 'after reply', r.choiceShown);
      const fixtureChecks = await afterTurn?.({ index, step, routes, t0 });
      for (const item of fixtureChecks ?? []) checkpoints.push({ ...item, name: `turn ${n} after reply: ${item.name}` });
    }
    const transcript = await page.locator('section.difm-chat:visible .difm-chat-conversation').first().innerText({ timeout: 1000 }).catch(() => '');
    return { approvals, shots, turnTimes, turnWindows, model, timedOut, transcript, routes, checkpoints };
  } finally {
    page.off('framenavigated', onNavigate);
  }
}
