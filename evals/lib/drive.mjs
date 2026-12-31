import { catalogCleanupFailure, catalogModelSelectionFailure } from './failure.mjs';
// Drives the real DIFM renderer like a user: opens a page, opens the dock or main chat, picks the
// engine, types prompts, confirms approval cards when the scenario allows it, and waits for idle.
import path from 'node:path';
import { finishApprovals, pollApproval } from './turn-approval.mjs';
import { runOwnerSetup } from './owner-setup.mjs';
import { engineId, inventoryModel, requestedSelection, waitForEngine } from './preflight.mjs';
import { routeOfUrl, visitRoute } from './route-url.mjs';

const ENGINE_LABEL = { claude: 'Claude Code', codex: 'Codex CLI', agy: 'Gemini (agy)', opencode: 'OpenCode' };
const APPROVE = /^(Start recording|Discard recording|Upload recording|Share transcript|Approve all|Approve|Allow once|Allow|Confirm and create|Confirm|Apply image edit|Accept|Continue|Yes)$/;
const DENY = /^(Deny|Decline|Reject|Cancel|Not now)$/;
const fallback = (operation, value) => (error) => {
  console.warn(catalogCleanupFailure(operation, error));
  return value;
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export const chatSection = ({ page, surface }) => page.locator(`section.difm-chat[data-view=${surface === 'main' ? 'page' : 'dock'}]:visible`).first();

export async function goto({ page, route }) {
  await visitRoute({ page, route: route.startsWith('/') ? route : `/${route}` });
  await page.waitForTimeout(1200);
}

/** Even a same-address harness visit supersedes a previous assistant visit. */
export async function gotoFromHarness({ page, route, routes, civilNow, reveal }) {
  const before = routes.length;
  await goto({ page, route });
  await reveal?.();
  if (routes.length === before) routes.push({ hash: routeOfUrl(page.url()), at: civilNow(), actor: 'harness' });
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
  }).catch(fallback('locate confirmation dialog', null));
  if (!id) return false;
  return page.locator(`[data-eval-confirm="${id}"]`).click().then(() => true, fallback('click confirmation dialog', false));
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
  pending.catch(fallback('complete bridge call'));
  while (!done) { await sleep(400); if (!done) await confirmAppDialog({ page }); }
  return pending;
}

export async function openSurface({ page, surface }) {
  if (surface === 'main') {
    await goto({ page, route: 'chat' });
  } else if (!(await chatSection({ page, surface }).isVisible().catch(fallback('inspect control', false)))) {
    // The Chat page has no side assistant, so a dock case whose route is `chat` must leave it first.
    if (routeOfUrl(page.url()).split('?')[0] === '/chat') await goto({ page, route: 'dashboard' });
    await page.locator('button[aria-controls="difm-assistant"]:visible').first().click();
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
  const fallback = routeOfUrl(page.url()).split('?')[0] === '/chat' ? 'main' : 'dock';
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
    await page.getByRole('menuitemradio', { name: model.label, exact: true }).click();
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

export async function pickEngine({ page, sec, engine, model, requireModel }) {
  await waitForEngine(page, engine);
  const agents = await bridge({ page, call: 'chat.listAgents', confirmDialogs: false });
  const agent = agents.find(({ id, available }) => id === engineId(engine) && available);
  const option = inventoryModel(agent, model);
  if (!agent || (model !== undefined && !option)) throw catalogModelSelectionFailure(engine);
  if (engine === 'external-driver') {
    await bridge({ page, call: 'chat.saveSelection', input: { agentId: engine, model }, confirmDialogs: false });
    await page.waitForFunction(async () => (await window.difm.chat.readSelection())?.agentId === 'external-driver');
  } else {
    await pickCliEngine({ page, sec, engine });
    await pickModel({ page, sec, model: option });
  }
  const selected = await bridge({ page, call: 'chat.readSelection', confirmDialogs: false });
  const selection = requestedSelection(agent, selected, model);
  if ((requireModel || agent.requireExplicitModelChoice) && !selection.configured) throw catalogModelSelectionFailure(engine);
  return { selection, label: engine === 'external-driver' ? engine : await pickerLabel(sec) };
}

async function pickerLabel(sec) {
  const labels = await sec.locator('button.jini-runtime-dropup-trigger').evaluateAll((els) => els.map((el) => el.getAttribute('aria-label')).filter(Boolean))
    .catch((error) => ({ unread: error?.name }));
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
  if (!(await pw.isVisible().catch(fallback('inspect control', false))) || await pw.inputValue().catch(fallback('inspect password field', 'x'))) return false;
  const form = pw.locator('xpath=ancestor::form[1]');
  if (secret.username) {
    const user = form.locator('input[type=text], input[type=email], input:not([type])').first();
    if (await user.isVisible().catch(fallback('inspect control', false)) && !(await user.inputValue())) await user.fill(secret.username);
  }
  await pw.fill(secret.password);
  await form.locator('button[type=submit]').first().click();
  return true;
}

export async function choiceCardVisible(page) {
  const form = page.locator('section.difm-chat:visible [data-choice-card="live"] iframe').first().contentFrame().locator('form');
  return form.isVisible();
}

function approvalState(options) {
  const { page, autoApprove } = options;
  const deny = autoApprove === 'deny';
  return { ...options, idle: 0, sawBusy: false, approvalStart: options.approvals.length, bridge, confirmAppDialog, decision: deny ? 'cancel' : 'confirm', kind: deny ? 'denied' : 'approved',
    fillPassword: (input) => fillPassword(input).catch(fallback('fill password card', false)),
    buttons: () => findButtons({ page, pattern: deny ? DENY : APPROVE }),
    readPending: () => bridge({ page, call: 'chat.approvals.readPending', confirmDialogs: false }) };
}

async function waitTurn(options) {
  const { nowElapsed, deadline } = options;
  const state = approvalState(options);
  while (nowElapsed() < deadline) {
    await sleep(1000);
    const result = await pollTurn(state);
    if (result) {
      await finishApprovals(state);
      return result;
    }
  }
  await finishApprovals(state);
  state.controlled?.finishPending?.();
  return { timedOut: true };
}

async function pollTurn(state) {
  const { page, sec, isBusy, hasReply, endOnChoice } = state;
  if (state.interrupted) {
    if (await stopped(isBusy, hasReply)) return { timedOut: false, interrupted: true };
    return;
  }
  if (await pollApproval(state)) { state.idle = 0; return; }
  if (endOnChoice && await choiceCardVisible(page)) return { timedOut: false, choiceShown: true };
  // A route change can hide the composer mid-turn. Check the backend as well,
  // and require a settled reply when the runner can read persisted turn state.
  if (await busyComposer(isBusy, sec)) {
    state.sawBusy = true;
    state.idle = 0;
    return;
  }
  if (hasReply && !await hasReply()) { state.idle = 0; return; }
  // Even a saved reply can race a late approval registration. Poll again before grading.
  if (++state.idle >= (hasReply ? 2 : state.sawBusy ? 3 : 20)) return { timedOut: false };
}

async function stopped(isBusy, hasReply) {
  return !(await isBusy?.()) && (!hasReply || await hasReply());
}

async function busyComposer(isBusy, sec) {
  return await isBusy?.() || await sec.locator('button.jini-composer-send--stop').isVisible();
}

export async function send({ sec, text, beforePrompt }) {
  await beforePrompt?.();
  const ta = sec.locator('textarea.jini-composer-input');
  await ta.click();
  await ta.fill(text);
  await ta.press('Enter');
}

async function fixtureAction({ page, approvals }, step) {
  if (step.dismissReadOnlyDialog) {
    const dialog = page.getByRole('dialog', { name: step.dismissReadOnlyDialog, exact: true });
    if (await dialog.isVisible()) await dialog.getByRole('button', { name: 'Close', exact: true }).click();
    return true;
  }
  if (step.bridge) { await bridge({ page, call: step.bridge, input: step.input }); return true; }
  if (step.wait) { await page.waitForTimeout(step.wait * 1000); return true; }
  if (step.click) return clickFixture(page, approvals, step);
  if (!step.acceptMemories && !step.rejectMemories) return false;
  return decideMemories(page, approvals, !step.rejectMemories);
}

async function decideMemories(page, approvals, accept) {
  const pending = await bridge({ page, call: 'memory.list', input: { state: 'candidate', query: '', offset: 0 } });
  for (const m of pending?.entries ?? []) {
    await bridge({ page, call: 'memory.mutate', input: { action: 'decide', id: m.id, accept } });
    approvals.push({ kind: accept ? 'approved' : 'denied', button: accept ? 'Accept memory' : 'Reject memory', text: m.text });
  }
  return true;
}

async function clickFixture(page, approvals, step) {
  const control = page.getByRole(step.role ?? 'button', { name: step.click, exact: true }).first();
  if (step.download) {
    const [download] = await Promise.all([page.waitForEvent('download', { timeout: 10_000 }), control.click()]);
    const failure = await download.failure();
    if (failure) throw new Error(`Download failed: ${failure}`);
  } else await control.click();
  await page.waitForTimeout(800);
  for (const b of await findButtons({ page, pattern: APPROVE })) approvals.push({ kind: 'shown', button: b.name, text: b.text });
  return true;
}

async function selectEngine(state) {
  const { page, sec, activeEngine: engine, c } = state;
  const model = (engine === state.engine ? process.env.DIFM_EVAL_MODEL : undefined) || c.models?.[engine];
  const picked = await pickEngine({ page, sec, engine, model, requireModel: state.requireModel });
  state.selection = picked.selection;
  state.model ??= picked.label;
}

async function surfaceAction(state, step) {
  const { page, surface, routes, civilNow } = state;
  if (step.reload) {
    await page.reload();
    state.sec = await openSurface({ page, surface });
  } else if (step.goto) {
    state.dockRoute = step.goto;
    await gotoFromHarness({ page, route: step.goto, routes, civilNow,
      reveal: surface === 'dock' ? async () => { state.sec = await openSurface({ page, surface }); } : undefined });
  } else if (step.surface) {
    if (step.surface === 'dock') await goto({ page, route: step.route ?? state.dockRoute });
    state.surface = step.surface;
    state.sec = await openSurface({ page, surface: step.surface });
  } else return false;
  return true;
}

async function ownerSteps(state, step, index) {
  if (step.ownerCheckpoint) await state.ownerCheckpoint(step.ownerCheckpoint, index);
  if (!step.ownerSetup) return false;
  await runOwnerSetup(step.ownerSetup);
  return true;
}

async function prepareStep(state, step, index) {
  if (await ownerSteps(state, step, index)) return true;
  if (await state.beforeTurn?.(step, index)) return true;
  if (await surfaceAction(state, step)) return true;
  if (!step.engine && !step.newChat) return fixtureAction(state, step);
  Object.assign(state, await visibleSurface(state));
  if (step.newChat) await newChat({ ...state, required: true });
  if (step.engine) state.activeEngine = step.engine === 'other'
    ? (state.activeEngine === 'claude' ? 'codex' : 'claude') : step.engine;
  await selectEngine(state);
  return true;
}

async function takeChecks(state, checks, phase, choiceShown = false) {
  if (!checks?.length) return;
  const { checkpoint, routes, approvals, approvalStart, t0, shots, checkpoints, n } = state;
  const outcomes = await checkpoint(checks, routes, approvals.slice(approvalStart), t0, shots, choiceShown);
  checkpoints.push(...outcomes.map((item) => ({ ...item, name: `turn ${n} ${phase}: ${item.name}` })));
  const failed = outcomes.filter(({ pass }) => !pass);
  if (phase === 'before consent' && failed.length) {
    throw new Error(`Consent preconditions failed: ${failed.map(({ name, detail }) => name + ' (' + detail + ')').join('; ')}. No consent was sent.`);
  }
}

export async function whileBusy(state, step, window) {
  const { page, sec, surface, beforePrompt } = state;
  const stop = sec.locator('button.jini-composer-send--stop');
  await stop.waitFor({ state: 'visible', timeout: 15_000 });
  if (step.whileBusy === 'reload') {
    await page.reload();
    state.sec = await openSurface({ page, surface });
  } else if (step.whileBusy === 'stop') {
    await stop.click();
  } else {
    await send({ sec, text: step.nextPrompt, beforePrompt });
    window.submissions = 2;
  }
}

function turnOptions(state, step, started, continuation) {
  const { page, c, approvals, routes, t0, index, hasReply, isBusy } = state;
  const autoApprove = step.autoApprove ?? c.autoApprove;
  const forbidApproval = step.checks?.some(({ type, kind, max }) => type === 'approvals' && !kind && max === 0) ||
    (c.suite === 'demo' && autoApprove === false);
  const controlled = state.turnControl?.({ page, step, since: started, approvals, forbidApproval,
    beforeApproval: (extra) => takeChecks(state, [...(step.beforeApprovalChecks ?? []), ...(extra ?? [])], 'before consent') });
  const { sec, log, nowElapsed, civilNow, hasReceipt } = state;
  const { interrupt, secret, endOnChoice, approvalOrigin, approvalTitle, approvalText, approvalSingleTrashItem } = step;
  return { page, sec, log, nowElapsed, civilNow, hasReceipt, approvals, interrupt, secret, endOnChoice,
    approvalOrigin, approvalTitle, approvalText, approvalSingleTrashItem,
    autoApprove, controlled, forbidApproval, deadline: state.hardDeadline, uiOnly: c.suite === 'demo',
    duringApproval: continuation ? undefined : step.duringApproval,
    beforeApproval: continuation ? undefined : async () => {
      await takeChecks(state, step.beforeApprovalChecks, 'before consent');
      await state.beforeApprovalCheckpoint?.({ index, step, routes, t0 });
    },
    hasReply: hasReply && (() => hasReply(started)), isBusy: () => isBusy?.(started) };
}

async function stopChoice({ page, isBusy, hasReply, nowElapsed, hardDeadline }, started) {
  // End without answering. Check persisted state after the stopped run settles.
  await page.locator('section.difm-chat:visible button.jini-composer-send--stop:visible').first().click({ timeout: 5000 });
  while (isBusy?.(started) || (hasReply && !hasReply(started))) {
    if (nowElapsed() >= hardDeadline) throw new Error('The unanswered choice turn did not stop.');
    await sleep(100);
  }
}

function stopsOnPurpose({ interrupt, endOnChoice, whileBusy: busy }, continuation) {
  return Boolean(interrupt || endOnChoice || (!continuation && busy === 'stop'));
}

async function sendTurn(state, step, text, continuation = false) {
  Object.assign(state, await visibleSurface(state));
  const { page, sec, index, activeEngine, selection, civilNow, nowElapsed, log, shotsDir, key } = state;
  state.n++;
  await state.onTurn?.(state.n);
  const wallStart = nowElapsed();
  const started = civilNow();
  const window = { step: index, since: started, realSince: Date.now(), engine: activeEngine, selection,
    expectsCancel: stopsOnPurpose(step, continuation) };
  state.turnWindows.push(window);
  state.t0 ??= started;
  state.actor = 'assistant';
  log(`  turn ${state.n}: ${text.slice(0, 100)}`);
  const reference = continuation ? undefined : state.selectedReference?.(step);
  // The fixture may select a Library item as the user; its token is not part of the authored prompt.
  await send({ sec, text: reference ? text + '\n\n' + reference : text, beforePrompt: state.beforePrompt });
  if (!continuation && step.whileBusy) await whileBusy(state, step, window);
  const options = turnOptions(state, step, started, continuation);
  const result = await waitTurn(options).catch(async (error) => {
    await page.locator('button.jini-composer-send--stop:visible').first().click({ timeout: 1500 }).catch(fallback('stop the unfinished assistant run'));
    throw error;
  });
  state.record(page.url());
  state.actor = 'harness';
  window.until = civilNow() + 1;
  window.realUntil = Date.now() + 1;
  state.turnTimes.push(Math.round((nowElapsed() - wallStart) / 100) / 10);
  const shot = path.join(shotsDir, `${key}-t${state.n}.png`);
  await page.screenshot({ path: shot }).catch(fallback('capture screenshot'));
  state.shots.push(shot);
  if (result.choiceShown) await stopChoice(state, started);
  if (!result.timedOut) options.controlled?.finish();
  return result;
}

function missingConsent(state, step, result) {
  if (state.turnControl || result.timedOut || result.interrupted) return false;
  if (!(step.beforeApprovalChecks?.length || step.approvalTitle || step.approvalText || step.approvalOrigin)) return false;
  return !state.approvals.slice(state.approvalStart).some(({ kind, matched }) => matched === true && ['approved', 'denied'].includes(kind));
}

async function handleConsent(state, step, result) {
  if (!missingConsent(state, step, result)) return result;
  const question = state.readReply?.(state.t0) ?? '';
  if (step.chatConsent && new RegExp(step.chatConsent.question, 'i').test(question)) {
    await takeChecks(state, step.beforeApprovalChecks, 'before consent');
    state.approvals.push({ kind: 'consent', via: 'chat', text: question.slice(0, 300) });
    return sendTurn(state, step, step.chatConsent.reply, true);
  }
  state.checkpoints.push({ name: `turn ${state.n}: approval boundary`, what: 'Expected consent before action', pass: false,
    detail: step.chatConsent ? 'No matching card or question asking for consent.' : 'No matching approval card was answered.' });
  return result;
}

async function runSteps(state) {
  for (const [index, step] of state.c.turns.entries()) {
    if (await prepareStep(state, step, index)) continue;
    const message = step.reply ?? step.say;
    if (!message && step.ownerCheckpoint) continue;
    if (!message) throw new Error(`Unknown step in ${state.c.id}: ${JSON.stringify(step)}`);
    Object.assign(state, { index, approvalStart: state.approvals.length, t0: undefined });
    const result = await handleConsent(state, step, await sendTurn(state, step, message));
    if (result.timedOut) return true;
    await takeChecks(state, step.checks, result.choiceShown ? 'after unanswered choice' : 'after reply', result.choiceShown);
    const fixtureChecks = await state.afterTurn?.({ index, step, routes: state.routes, t0: state.t0 });
    for (const item of fixtureChecks ?? []) state.checkpoints.push({ ...item, name: `turn ${state.n} after reply: ${item.name}` });
  }
  return false;
}

/**
 * Runs one case's turns. Step kinds: { say }, { newChat: true }, { goto }, { bridge, input },
 * { acceptMemories: true }, { dismissReadOnlyDialog: title }, { wait: seconds }, { click: "Accessible name", role?, download? }.
 * A chat turn can also specify { duringApproval: { call, input } } before answering its first approval.
 */
export async function runTurns(options) {
  const { page, c, engine, progress } = options;
  const drive = { routes: [], approvals: [], turnTimes: [], turnWindows: [], checkpoints: [] };
  if (progress) progress.drive = drive;
  const state = { civilNow: Date.now, nowElapsed: Date.now, ...options, ...drive, n: 0, shots: [], actor: 'harness',
    activeEngine: engine, surface: c.surface, dockRoute: routeOfUrl(page.url()).slice(1) };
  state.record = (url) => {
    const route = routeOfUrl(url);
    const hash = route === '/' ? '/chat' : route;
    if (drive.routes.at(-1)?.hash !== hash) drive.routes.push({ hash, at: state.civilNow(), actor: state.actor });
  };
  const onNavigate = (frame) => { if (frame === page.mainFrame()) state.record(frame.url()); };
  page.on('framenavigated', onNavigate);
  try {
    state.sec = await openSurface(state);
    await newChat(state);
    await selectEngine(state);
    state.record(page.url());
    await state.onSurface?.(state.sec);
    const timedOut = await runSteps(state);
    const transcript = await page.locator('section.difm-chat:visible .difm-chat-conversation').first().innerText({ timeout: 1000 })
      .catch(fallback('read transcript', ''));
    return { ...drive, shots: state.shots, model: state.model, timedOut, transcript };
  } finally {
    page.off('framenavigated', onNavigate);
  }
}
