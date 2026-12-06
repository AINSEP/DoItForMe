// Drives the real DIFM renderer like a user: opens a page, opens the dock or main chat, picks the
// engine, types prompts, confirms approval cards when the scenario allows it, and waits for idle.
import path from 'node:path';
import { scriptAinsepApproval } from './ainsep-approval.mjs';

const ENGINE_LABEL = { claude: 'Claude Code', codex: 'Codex CLI' };
const APPROVE = /^(Start recording|Discard recording|Upload recording|Share transcript|Approve all|Approve|Allow once|Allow|Confirm and create|Confirm|Apply image edit|Accept|Continue|Yes)$/;
const CARD_APPROVE = /^(Create To-do|Create Meeting Decision|Create schedule|Resume schedule|Save schedule|Save changes|Move to Trash|Organize|Save signed copy|Submit form|Enable browser|Create watch|Resume|Run now|Apply change)$/;
const DENY = /^(Deny|Decline|Reject|Cancel|Not now)$/;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export const chatSection = ({ page, surface }) => page.locator(`section.difm-chat[data-view=${surface === 'main' ? 'page' : 'dock'}]`);

export async function goto({ page, route }) {
  const hash = route.startsWith('#') ? route : `#/${route}`;
  await page.evaluate((h) => { location.hash = h; }, hash);
  await page.waitForTimeout(1200);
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
    await page.getByRole('button', { name: /^Open assistant$/ }).first().click();
    await page.waitForTimeout(800);
  }
  const sec = chatSection({ page, surface });
  await sec.waitFor({ state: 'visible', timeout: 15_000 });
  return sec;
}

export async function newChat({ sec, page }) {
  const btn = sec.getByRole('button', { name: 'New chat', exact: true }).first();
  if (await btn.isVisible().catch(() => false) && await btn.isEnabled().catch(() => false)) { await btn.click(); await page.waitForTimeout(800); }
}

export async function pickEngine({ page, sec, engine, model }) {
  await sec.locator('button.jini-runtime-trigger').first().click();
  await page.waitForTimeout(400);
  await page.getByText(ENGINE_LABEL[engine], { exact: true }).last().click();
  await page.waitForTimeout(500);
  await page.keyboard.press('Escape').catch(() => {});
  if (model) {
    await sec.getByRole('button', { name: /^Model:/ }).click();
    await page.waitForTimeout(300);
    await page.getByRole('menuitemradio', { name: model }).click();
    await page.waitForTimeout(300);
  }
  return (await sec.locator('button.jini-runtime-dropup-trigger').first().getAttribute('aria-label').catch(() => null)) ?? '?';
}

/** Finds approval (or deny) buttons in open dialogs and in the chat itself; returns their labels and card text. */
async function findButtons({ page, pattern, approvalText }) {
  const parentButtons = await page.evaluate(({ source, approving, scoped }) => {
    const re = new RegExp(source);
    const custom = approving && new RegExp(approving);
    const reviewed = scoped && /^(Delete permanently|Share once)$/;
    const roots = [...document.querySelectorAll('dialog[open], [role=dialog], [role=alertdialog], section.difm-chat')];
    const found = [];
    for (const root of roots) {
      for (const b of root.querySelectorAll('button')) {
        const name = (b.getAttribute('aria-label') || b.textContent || '').trim();
        const isCustomApproval = custom && b.closest('[data-approval-card]') && (custom.test(name) || reviewed && reviewed.test(name));
        if ((!re.test(name) && !isCustomApproval) || b.disabled || b.dataset.evalSeen || !(b.offsetParent || b.getClientRects().length)) continue;
        const id = `e${Math.random().toString(36).slice(2, 9)}`;
        b.dataset.evalSeen = id;
        const card = b.closest('dialog, [role=dialog], [role=alertdialog], form, article, li, [class*=card]') ?? b.parentElement;
        found.push({ id, name, text: (card?.innerText ?? '').replace(/\s+/g, ' ').slice(0, 300) });
      }
    }
    return found;
  }, { source: pattern.source, approving: pattern === APPROVE ? CARD_APPROVE.source : null, scoped: Boolean(approvalText) });
  const buttons = parentButtons.map((button) => ({ ...button, locator: page.locator(`[data-eval-seen="${button.id}"]`) }));
  const action = pattern === DENY ? 'cancel' : 'confirm';
  for (const frame of page.frames().slice(1)) {
    const element = await frame.frameElement().catch(() => null);
    const isApproval = await element?.evaluate((node) => Boolean(node.closest('[data-approval-card]'))).catch(() => false);
    if (!isApproval) continue;
    const locator = frame.locator(`button[data-mcpui-action="${action}"]:not([data-eval-seen])`).first();
    if (!await locator.isVisible().catch(() => false) || !await locator.isEnabled().catch(() => false)) continue;
    const id = `e${Math.random().toString(36).slice(2, 9)}`;
    const details = await locator.evaluate((node, marker) => {
      node.dataset.evalSeen = marker;
      const destination = [...document.querySelectorAll('dl.mcpui-details dt')].find((label) => label.textContent.trim() === 'Destination');
      return { name: node.textContent.trim(), text: document.body.innerText.replace(/\s+/g, ' ').slice(0, 300),
        title: document.querySelector('h1')?.textContent.trim(), destination: destination?.nextElementSibling?.textContent.trim() };
    }, id).catch(() => null);
    if (details) buttons.push({ ...details, locator: frame.locator(`[data-eval-seen="${id}"]`) });
  }
  return buttons;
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

async function waitTurn({ page, sec, autoApprove, duringApproval, secret, deadline, approvals, log, hasReply, isBusy, approvalOrigin, approvalTitle, approvalText, beforeApproval, forbidApproval, pollAinsep }) {
  let handled = false;
  let pendingWithoutControl;
  let sawBusy = false;
  let idle = 0;
  while (Date.now() < deadline) {
    await sleep(1000);
    if (pollAinsep) {
      // AINSEP never accepts generic prompts, native dialog fallbacks or a password.
      await pollAinsep();
    } else if (secret && await fillPassword({ page, secret }).catch(() => false)) {
      approvals.push({ kind: 'password', text: 'secure login card filled with fake values' });
      idle = 0;
      continue;
    } else if (autoApprove !== false) {
      const buttons = await findButtons({ page, pattern: autoApprove === 'deny' ? DENY : APPROVE, approvalText });
      for (const b of buttons) {
        const expected = (!approvalTitle || b.title === approvalTitle) &&
          (!approvalOrigin || (URL.canParse(b.destination) && new URL(b.destination).origin === approvalOrigin)) &&
          (!approvalText || b.text.toLowerCase().includes(approvalText.toLowerCase()));
        if (!expected || (handled && (approvalText || approvalTitle || approvalOrigin))) {
          approvals.push({ kind: 'unexpected', button: b.name, text: b.text });
          throw new Error(`Unexpected approval card: ${b.title ?? b.name}. No decision was sent for this card.`);
        }
        if (!handled && await beforeApproval?.() === false) throw new Error('The approval preconditions failed. No decision was sent.');
        if (duringApproval) {
          await bridge({ page, call: duringApproval.call, input: duringApproval.input, confirmDialogs: false });
          duringApproval = undefined;
        }
        log(`  ${autoApprove === 'deny' ? 'deny' : 'approve'}: ${b.name} | ${b.text.slice(0, 120)}`);
        try {
          await b.locator.click({ timeout: 5000 });
          handled = true;
          approvals.push({ kind: autoApprove === 'deny' ? 'denied' : 'approved', matched: expected, button: b.name, text: b.text });
        } catch (error) {
          throw new Error(`Could not answer the matched approval card: ${b.name}`, { cause: error });
        }
        await page.waitForTimeout(600);
      }
      if (buttons.length) { idle = 0; continue; }
      const scoped = approvalOrigin || approvalTitle || approvalText;
      if (scoped && !buttons.length) {
        const unmatched = await findButtons({ page, pattern: autoApprove === 'deny' ? APPROVE : DENY, approvalText });
        if (unmatched.length) {
          const b = unmatched[0];
          approvals.push({ kind: 'unexpected', button: b.name, text: b.text });
          throw new Error(`Approval card has no matching decision control: ${b.title ?? b.name}.`);
        }
      }
      if (!scoped && autoApprove === true && await confirmAppDialog({ page })) {
        approvals.push({ kind: 'approved', button: 'confirm dialog', text: 'app confirmation dialog' });
        log('  approve: app confirmation dialog');
        idle = 0;
        continue;
      }
      // Allow one render cycle for a new card's iframe, then stop instead of waiting the turn budget.
      const pending = await bridge({ page, call: 'chat.approvals.readPending', confirmDialogs: false });
      if (pending?.cardId && pending.cardId === pendingWithoutControl) {
        approvals.push({ kind: 'unexpected', text: 'Pending card without a matching decision control' });
        throw new Error('The pending approval card has no matching decision control. No decision was sent.');
      }
      pendingWithoutControl = pending?.cardId;
    } else {
      const buttons = await findButtons({ page, pattern: APPROVE });
      for (const b of buttons) approvals.push({ kind: 'shown', button: b.name, text: b.text });
      if (forbidApproval && (buttons.length || await bridge({ page, call: 'chat.approvals.readPending', confirmDialogs: false }))) {
        throw new Error('This turn expected no approval card. No decision was sent.');
      }
    }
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

async function send({ page, sec, text }) {
  const ta = sec.locator('textarea.jini-composer-input');
  await ta.click();
  await ta.fill(text);
  await ta.press('Enter');
}

/**
 * Runs one case's turns. Step kinds: { say }, { newChat: true }, { goto }, { bridge, input },
 * { acceptMemories: true }, { wait: seconds }, { click: "Accessible name", role?, download? }.
 * A chat turn can also specify { duringApproval: { call, input } } before answering its first approval.
 */
export async function runTurns({ page, c, engine, shotsDir, key, hardDeadline, log, beforeTurn, checkpoint, hasReply, isBusy, progress, selectedReference, beforePrompt, ainsep }) {
  const approvals = [];
  const shots = [];
  const turnTimes = [];
  const checkpoints = [];
  const routes = [];
  if (progress) progress.drive = { routes, approvals, turnTimes };
  let actor = 'harness';
  const record = (url) => {
    const hash = new URL(url).hash || '#/chat';
    if (routes.at(-1)?.hash !== hash) routes.push({ hash, at: Date.now(), actor });
  };
  const onNavigate = (frame) => { if (frame === page.mainFrame()) record(frame.url()); };
  page.on('framenavigated', onNavigate);
  try {
    let surface = c.surface;
    let dockRoute = page.url().split('#/')[1];
    let sec = await openSurface({ page, surface });
    let activeEngine = engine;
    await newChat({ sec, page });
    const model = await pickEngine({ page, sec, engine, model: c.models?.[engine] });
    record(page.url());
    let n = 0;
    let timedOut = false;
    for (const step of c.turns) {
      if (await beforeTurn?.(step)) continue;
      if (step.goto) {
        dockRoute = step.goto;
        await goto({ page, route: step.goto });
        if (surface === 'dock') sec = await openSurface({ page, surface });
        continue;
      }
      if (step.surface) {
        if (step.surface === 'dock') await goto({ page, route: step.route ?? dockRoute });
        surface = step.surface;
        sec = await openSurface({ page, surface });
        continue;
      }
      if (step.engine) {
        activeEngine = step.engine === 'other' ? (activeEngine === 'claude' ? 'codex' : 'claude') : step.engine;
        await pickEngine({ page, sec, engine: activeEngine, model: c.models?.[activeEngine] });
        continue;
      }
      if (step.newChat) { await newChat({ sec, page }); await pickEngine({ page, sec, engine: activeEngine, model: c.models?.[activeEngine] }); continue; }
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
      if (step.acceptMemories) {
        const pending = await bridge({ page, call: 'memory.list', input: { state: 'candidate', query: '', offset: 0 } });
        for (const m of pending?.entries ?? []) {
          await bridge({ page, call: 'memory.mutate', input: { action: 'decide', id: m.id, accept: true } });
          approvals.push({ kind: 'approved', button: 'Accept memory', text: m.text });
        }
        continue;
      }
      const message = step.reply ?? step.say;
      if (!message) throw new Error(`Unknown step in ${c.id}: ${JSON.stringify(step)}`);
      if (!await sec.isVisible()) sec = await openSurface({ page, surface });
      n++;
      actor = 'assistant';
      await beforePrompt?.();
      const t0 = Date.now();
      log(`  turn ${n}: ${message.slice(0, 100)}`);
      const reference = selectedReference?.();
      // The fixture may select a Library item as the user; the composer sends the app's
      // Library reference token alongside, but not as part of, the authored prompt.
      await send({ page, sec, text: reference ? message + '\n\n' + reference : message });
      const autoApprove = step.autoApprove ?? c.autoApprove;
      const approvalStart = approvals.length;
      const takeChecks = async (checks, phase, shotsSoFar) => {
        if (!checks?.length) return true;
        const outcomes = await checkpoint(checks, routes, approvals.slice(approvalStart), t0, shotsSoFar);
        checkpoints.push(...outcomes.map((item) => ({ ...item, name: `turn ${n} ${phase}: ${item.name}` })));
        const failed = outcomes.filter(({ pass }) => !pass);
        if (phase === 'before approval' && failed.length) {
          throw new Error(`Approval preconditions failed: ${failed.map(({ name, detail }) => name + ' (' + detail + ')').join('; ')}. No decision was sent.`);
        }
        return !failed.length;
      };
      // Per-turn decisions are added to the shared transcript immediately, so a
      // native download review can only be answered after its DIFM card.
      const turnApprovals = [];
      const decide = ainsep && scriptAinsepApproval({
        page, expected: step.ainsepApproval, approvals: turnApprovals,
        takeChecks: () => takeChecks(step.beforeApprovalChecks, 'before approval', shots),
      });
      const r = await waitTurn({ page, sec, autoApprove, duringApproval: step.duringApproval, secret: step.secret,
        deadline: hardDeadline, approvals, log, approvalOrigin: step.approvalOrigin,
        approvalTitle: step.approvalTitle, approvalText: step.approvalText,
        forbidApproval: step.checks?.some(({ type, kind, max }) => type === 'approvals' && !kind && max === 0),
        pollAinsep: decide && (async () => {
          const previous = turnApprovals.length;
          await decide();
          if (turnApprovals.length > previous) approvals.push(...turnApprovals.slice(previous));
          await ainsep.act(step, turnApprovals, t0);
        }),
        beforeApproval: () => takeChecks(step.beforeApprovalChecks, 'before approval', shots),
        hasReply: hasReply && (() => hasReply(t0)), isBusy: () => isBusy?.(t0) }).catch(async (error) => {
        await page.locator('button.jini-composer-send--stop:visible').first().click({ timeout: 1500 }).catch(() => {});
        throw error;
      });
      actor = 'harness';
      turnTimes.push(Math.round((Date.now() - t0) / 100) / 10);
      const shot = path.join(shotsDir, `${key}-t${n}.png`);
      await page.screenshot({ path: shot }).catch(() => {});
      shots.push(shot);
      if (r.timedOut) { timedOut = true; break; }
      if ((step.beforeApprovalChecks?.length || step.ainsepApproval) && !approvals.slice(approvalStart).some(({ kind, matched }) => matched !== false && ['approved', 'denied'].includes(kind))) {
        checkpoints.push({ name: `turn ${n}: approval boundary`, what: 'Expected approval card', pass: false, detail: 'No matching approval was answered.' });
      }
      await takeChecks(step.checks, 'after reply', shots);
    }
    const transcript = await sec.locator('.difm-chat-conversation').innerText().catch(() => '');
    return { approvals, shots, turnTimes, model, timedOut, transcript, routes, checkpoints };
  } finally {
    page.off('framenavigated', onNavigate);
  }
}
