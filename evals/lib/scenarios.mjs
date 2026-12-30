// Loads evals/scenarios/*.json, fills date templates and expands cases into runs.
import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import { validateDemoMetadata } from './demo-metadata.mjs';
import { validateOwnerSetup } from './owner-setup.mjs';

const WEEKDAYS = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];
const pad = (n) => String(n).padStart(2, '0');
const isoDate = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const longDate = (d) => d.toLocaleDateString('en-US', { month: 'long', day: 'numeric' });

function shift({ now, spec }) {
  const base = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  if (spec.startsWith('week-')) {
    const day = WEEKDAYS.indexOf(spec.slice(5));
    if (day < 0) throw new Error(`Unknown day of this week "${spec}".`);
    base.setDate(base.getDate() + ((day + 6) % 7) - ((base.getDay() + 6) % 7));
    return base;
  }
  const weekday = WEEKDAYS.indexOf(spec.toLowerCase());
  if (weekday >= 0) {
    const ahead = ((weekday - base.getDay() + 7) % 7) || 7;
    base.setDate(base.getDate() + ahead);
    return base;
  }
  const n = Number(spec || 0);
  if (!Number.isInteger(n)) throw new Error(`Unknown date offset "${spec}".`);
  base.setDate(base.getDate() + n);
  return base;
}

/** Dates accept offsets, weekday names for next occurrences, or week-fri for Friday of the current week. */
export function fill(value, now = new Date(), browser) {
  if (typeof value === 'string') {
    return value
      .replace(/\{\{tz\}\}/g, Intl.DateTimeFormat().resolvedOptions().timeZone)
      .replace(/\{\{(date|longdate):([^}]*)\}\}/g, (_, kind, spec) => {
        const d = shift({ now, spec: spec.trim() });
        return kind === 'date' ? isoDate(d) : longDate(d);
      })
      .replace(/\{\{browser\.([\w.]+)\}\}/g, (placeholder, name) => {
        const field = name.split('.').reduce((entry, key) => entry?.[key], browser);
        return field === undefined ? placeholder : String(field);
      });
  }
  if (Array.isArray(value)) return value.map((v) => fill(v, now, browser));
  if (value && typeof value === 'object') return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, fill(v, now, browser)]));
  return value;
}

export const demoRoutes = {
  docs: (id) => `office-docs?id=${id}`,
  sheets: (id) => `office-sheets?id=${id}`,
  pdfs: (id) => `pdfs/${id}`,
  decks: (id) => `slides/${id}`,
  views: (id) => `view-${id}`,
  media: (id) => `library/${id}`,
};

// `harness` cases check the runner's own grading, so they stay out of the model tiers.
export const SUITES = ['ainsep', 'demo', 'nav-matrix', 'first-call', 'harness'];
const nonOutcome = new Set(['reply', 'judge', 'approvals', 'capture', 'fixtureEvent']);
const stateOutcome = ({ type, query }) => typeof type === 'string' && !nonOutcome.has(type)
  && (type !== 'sql' || (typeof query === 'string' && /\b(?:FROM|JOIN)\s+(?!command_operations\b|tool_attempts\b)[a-z_]/i.test(query)));

const DEFAULTS = { surface: 'dock', engines: ['claude', 'codex'], autoApprove: true, maxFailedTools: 0, budget: { claude: 90, codex: 270 }, tier: 'core' };

function validate({ file, c }) {
  const where = `${file} ${c.id ?? '(no id)'}`;
  if (!/^[a-z0-9-]+$/.test(c.id ?? '')) throw new Error(`${where}: id must be kebab-case.`);
  if (!Array.isArray(c.turns) || !c.turns.length) throw new Error(`${where}: needs at least one turn.`);
  for (const { calendarLocal } of [...(c.fixture ?? []), ...c.turns]) {
    if (calendarLocal && !(calendarLocal.existingTitle || (calendarLocal.title && calendarLocal.start))) {
      throw new Error(`${where}: a local Calendar seed needs a title and start, or an existingTitle to edit.`);
    }
  }
  for (const step of c.turns) {
    validateOwnerSetup(step, where);
    if (step.endOnChoice && (step !== c.turns.at(-1) || !step.say || !(step.checks ?? []).some(({ type }) => type === 'taskCreateOrChoice'))) {
      throw new Error(`${where}: ending on an unanswered choice requires a final outcome-checked prompt.`);
    }
    if (step.reference && (!['work', 'lookup'].every((key) => Array.isArray(step.reference[key]) &&
      step.reference[key].every((entry) => typeof entry === 'string' && entry.trim())) ||
      (step.reference.seconds !== undefined && !(Number.isFinite(step.reference.seconds) && step.reference.seconds > 0)))) {
      throw new Error(`${where}: efficiency reference needs work and lookup lists and optional positive seconds.`);
    }
    if (step.interrupt && (!step.say || !step.approvalText || !step.beforeApprovalChecks?.length ||
      (step.autoApprove ?? c.autoApprove) !== false)) throw new Error(`${where}: interruption needs a prompt and a scoped approval checkpoint without auto-approval.`);
    if (step.whileBusy && (!['reload', 'send', 'stop'].includes(step.whileBusy) ||
      !(step.say || step.reply) || (step.whileBusy === 'send') !== Boolean(step.nextPrompt?.trim()))) {
      throw new Error(`${where}: a busy interaction needs a prompt; only send needs nextPrompt.`);
    }
    if (step.calendarFault || step.calendarExternal) throw new Error(`${where}: the fake Calendar provider is gone; use calendarLocal.`);
    if (step.acceptMemories && step.rejectMemories) throw new Error(`${where}: choose one memory decision.`);
    if (step.say && step.reply) throw new Error(`${where}: use say or scripted reply, not both.`);
    if (step.referenceDocument !== undefined && (typeof step.referenceDocument !== 'string' ||
      !step.referenceDocument.trim() || !(step.say || step.reply))) {
      throw new Error(`${where}: referenceDocument needs an exact Office document title and a prompt.`);
    }
    if (step.surface && !['dock', 'main'].includes(step.surface)) throw new Error(`${where}: invalid surface switch.`);
    if (step.engine && !['claude', 'codex', 'other'].includes(step.engine)) throw new Error(`${where}: invalid engine switch.`);
    if ((step.ainsepActions || step.browserApprovals || step.ainsepConnect) && !c.browserFixture) throw new Error(`${where}: AINSEP controls require the ainsep suite.`);
    for (const approval of step.browserApprovals ?? []) {
      const target = !approval.kind && approval.route?.startsWith('/');
      if (!['confirm', 'cancel'].includes(approval.decision) || !target ||
        !approval.includes?.length || !approval.includes.every((text) => typeof text === 'string' && text.trim())) {
        throw new Error(`${where}: every browser approval needs a decision, exact route and matching action details.`);
      }
    }
    if (step.chatConsent) {
      const { question, reply } = step.chatConsent;
      if (typeof question !== 'string' || !question || typeof reply !== 'string' || !reply.trim() ||
        (step.autoApprove ?? c.autoApprove) !== true || !step.approvalText || !step.beforeApprovalChecks?.length || step.duringApproval) {
        throw new Error(`${where}: chat consent needs a question pattern, a scripted affirmative reply and approval preconditions.`);
      }
      new RegExp(question, 'i');
    }
  }
  if (Object.hasOwn(c, 'calendarFixture') || Object.hasOwn(c, 'calendarFault')) throw new Error(`${where}: the fake Calendar provider is gone; seed the local Calendar with calendarLocal.`);
  if (!['dock', 'main'].includes(c.surface)) throw new Error(`${where}: surface must be dock or main.`);
  for (const e of c.engines) if (!['claude', 'codex'].includes(e)) throw new Error(`${where}: unknown engine ${e}.`);
  if (!Array.isArray(c.checks)) throw new Error(`${where}: checks must be a list.`);
  if (!c.checks.length) throw new Error(`${where}: needs at least one outcome check.`);
  if (['nav-matrix', 'first-call'].includes(c.suite) || c.regression) {
    const outcomes = [...c.checks, ...c.turns.flatMap(({ checks = [] }) => checks)];
    if (!outcomes.some(stateOutcome)) throw new Error(`${where}: needs a persisted or rendered outcome check.`);
  }
  if (c.suite === 'first-call' && (!/^[a-z][\w.-]*$/i.test(c.command ?? '') || c.turns.length !== 1 || !c.turns[0].say?.trim())) {
    throw new Error(`${where}: first-call needs a command ID and one natural-language prompt.`);
  }
  if (c.suite !== undefined && !SUITES.includes(c.suite) || c.suite !== 'demo' && Boolean(c.browserFixture) !== (c.suite === 'ainsep')) {
    throw new Error(`${where}: browser fixtures require an opt-in suite.`);
  }
  validateDemoMetadata(c, where);
  const checks = [...c.checks, ...c.turns.flatMap((step) => [...(step.checks ?? []), ...(step.beforeApprovalChecks ?? [])])];
  for (const check of checks.filter(({ type }) => type === 'endsOn')) {
    const page = typeof check.page === 'string' && check.page.length > 0;
    if (check.stayHere === true ? page || check.item || check.tab || check.mode : !page || check.stayHere !== undefined) {
      throw new Error(`${where}: endsOn needs a page (with optional item/tab/mode) or stayHere: true.`);
    }
    if (check.item && (!['task', 'calendarEvent', 'deck', 'doc', 'sheet', 'note', 'pdf', 'file', 'view', 'folder'].includes(check.item.kind)
      || typeof check.item.title !== 'string' || !check.item.title)) throw new Error(`${where}: endsOn item needs a kind and title matcher.`);
    if (check.filesViewer && (check.page !== 'pdfs' || check.item?.kind !== 'pdf')) throw new Error(`${where}: filesViewer requires an exact PDF destination.`);
  }
  if (!['core', 'stress'].includes(c.tier)) throw new Error(`${where}: tier must be core or stress.`);
  if (c.demo && (!c.checks.length || !c.checks.some(({ type }) => !['reply', 'judge', 'approvals'].includes(type)))) {
    throw new Error(`${where}: a demo case needs a persisted or rendered state check.`);
  }
  if (c.openDemo && (!c.demo || !Object.hasOwn(demoRoutes, c.openDemo.type) || !c.openDemo.name?.trim())) {
    throw new Error(`${where}: openDemo needs a demo profile, a supported item type and a title.`);
  }
  for (const engine of c.engines) {
    if (!Number.isFinite(c.budget[engine]) || c.budget[engine] <= 0) throw new Error(`${where}: invalid ${engine} budget.`);
  }
}

export async function loadScenarios({ dir }) {
  const files = (await readdir(dir)).filter((f) => f.endsWith('.json')).sort();
  const cases = [];
  const ids = new Set();
  for (const file of files) {
    const doc = JSON.parse(await readFile(path.join(dir, file), 'utf8'));
    for (const raw of doc.cases ?? []) {
      const c = { ...DEFAULTS, page: doc.page, route: doc.route, demo: doc.demo, holdout: doc.holdout,
        suite: doc.suite, browserFixture: doc.browserFixture ?? doc.suite === 'ainsep', tier: doc.tier ?? DEFAULTS.tier,
        ...(doc.suite === 'demo' ? { autoApprove: false } : {}), ...raw, budget: { ...DEFAULTS.budget, ...doc.budget, ...raw.budget }, file };
      validate({ file, c });
      if (ids.has(c.id)) throw new Error(`Duplicate case id ${c.id}.`);
      ids.add(c.id);
      cases.push(c);
    }
  }
  const commands = cases.filter(({ suite }) => suite === 'first-call').map(({ command }) => command);
  if (commands.length !== new Set(commands).size) throw new Error('Duplicate first-call command.');
  return cases;
}

function caseEngines(c, { engine, quick }) {
  // agy (Antigravity) runs the Codex variant of each case with the Codex time budget.

  // OpenCode uses the same variant and budget.
  if (engine === 'agy' || engine === 'opencode') {
    if (!c.engines.includes('codex')) return [];
    c.budget[engine] ??= c.budget.codex;
    return [engine];
  }
  if (quick && !engine) return c.engines.filter((id) => id === 'claude');
  return c.engines.filter((id) => !engine || id === engine);
}

function expandRuns(c, { wanted, engine, quick, repeat }) {
  const pinned = wanted?.filter(([id, e]) => id === c.id && e).map(([, e]) => e) ?? [];
  const engines = caseEngines(c, { engine, quick });
  const runs = [];
  for (const e of engines) {
    if (pinned.length && !pinned.includes(e)) continue;
    for (let attempt = 1; attempt <= repeat; attempt++) runs.push({ c, engine: e, attempt });
  }
  return runs;
}

/** Picks the cases for this run and expands them into (case, engine, attempt) runs. */
export function selectRuns({ cases, suite, page, engine, quick, stress, only, repeat, allTiers = false, holdout = false }) {
  // Tiers: the default and --quick runs use "core" cases; --stress runs only "tier": "stress" cases.
  // --case picks by id from either tier.
  const scoped = cases.filter((c) => c.suite === suite);
  let picked = only || allTiers || suite === 'demo' ? scoped : scoped.filter((c) =>
    holdout ? c.holdout : !c.holdout && c.tier === (stress ? 'stress' : 'core'));
  if (page) picked = picked.filter((c) => c.page === page || c.file === `${page}.json`);
  // --case id or id:engine (for example todos-create:claude,trash-restore:codex)
  const wanted = only?.map((x) => x.split(':'));
  if (wanted) picked = picked.filter((c) => wanted.some(([id]) => id === c.id));
  if (quick) picked = picked.filter((c) => c.quick);
  return picked.flatMap((c) => expandRuns(c, { wanted, engine, quick, repeat }));
}
