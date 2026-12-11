import { query } from './db.mjs';
import { metaTools, readToolEvents, uniqueToolCalls } from './invoke-metrics.mjs';
import { collectFailures } from './tool-failures.mjs';

function retries(calls) {
  const nextAfterFailure = new Map();
  return calls.filter((call) => {
    const tool = call.dispatch ?? call.name;
    const command = call.command ?? (call.dispatch ? call.name : call.input?.id);
    const key = JSON.stringify([tool, typeof command === 'string' ? command : null]);
    const previous = nextAfterFailure.get(key) ?? Infinity;
    if (call.failed) nextAfterFailure.set(key, Math.min(previous, call.resultAt));
    return previous <= call.at;
  }).length;
}

function operationCounts({ dataDir, since, until = null }) {
  const rows = query({ dataDir, sql: `SELECT command, sum(state='applied') AS applied, sum(state='failed') AS failed
    FROM command_operations WHERE actor='agent' AND at>=? AND (? IS NULL OR at<?)
      AND state IN ('applied','failed') GROUP BY command ORDER BY command`, params: [since, until, until] });
  return Object.fromEntries(rows.map(({ command, ...counts }) => [command, counts]));
}

function counts(calls, failed, ops, seconds) {
  const lookup = calls.filter(({ name }) => metaTools.has(name) || name === 'read_tool_result' ||
    /^(?:functions\.)?(?:mcp__[^_]+__)?tool_?search(?:_tool_(?:regex|bm25))?$/iu.test(name)).length;
  const work = calls.filter(({ name, delegated, bridge, command }) => delegated ||
    (bridge && name === 'difm_command_dispatch' && command) || name === 'assistant_ask_choice').length;
  return { calls: calls.length, work, lookup, other: calls.length - work - lookup, failed, retries: retries(calls), ops, seconds };
}

function budgetFor(reference) {
  if (!reference) return null;
  return { work: 2 * reference.work.length, lookup: 2 * reference.lookup.length, failed: 0, retries: 0,
    ...(reference.seconds !== undefined && { seconds: 2 * reference.seconds }) };
}

function overBudget(actual, budget) {
  return Object.entries(budget ?? {}).filter(([key, limit]) => actual[key] > limit)
    .map(([key, limit]) => key === 'seconds' ? `${actual.seconds}/${limit}s` : `${key} ${actual[key]}/${limit}`);
}

export async function measureEfficiency({ dataDir, since, drive, steps, seconds, failures }) {
  const calls = uniqueToolCalls(await readToolEvents(dataDir), since);
  const turns = [];
  for (const [i, window] of (drive.turnWindows ?? []).entries()) {
    const { step, until = null } = window;
    const reference = steps[step]?.reference;
    // A continuation of a consent prompt has its own call/retry window, but no independent reference.
    const budget = budgetFor(drive.turnWindows[i - 1]?.step === step ? undefined : reference);
    const failed = (await collectFailures({ dataDir, ...window })).total;
    const actual = counts(calls.filter(({ at }) => at >= window.since && (until === null || at < until)),
      failed, operationCounts({ dataDir, since: window.since, until }), drive.turnTimes[i]);
    turns.push({ number: i + 1, step: step + 1, ...actual, budget, over: overBudget(actual, budget) });
  }
  const actual = counts(calls, failures.total, operationCounts({ dataDir, since }), seconds);
  // Retries never cross turn boundaries, even when the same operation appears in a follow-up.
  actual.retries = turns.reduce((sum, turn) => sum + turn.retries, 0);
  const referenced = turns.filter(({ budget }) => budget);
  const budget = referenced.length && referenced.length === turns.length ? {
    work: referenced.reduce((sum, turn) => sum + turn.budget.work, 0),
    lookup: referenced.reduce((sum, turn) => sum + turn.budget.lookup, 0), failed: 0, retries: 0,
    ...(referenced.every((turn) => turn.budget.seconds !== undefined) && {
      seconds: referenced.reduce((sum, turn) => sum + turn.budget.seconds, 0),
    }),
  } : null;
  const turnOver = turns.flatMap(({ number, over }) => over.map((description) => `turn ${number} ${description}`));
  return { ...actual, budget, turns, referenced: referenced.length,
    over: turnOver.length ? turnOver : overBudget(actual, budget) };
}

export function efficiencyLabel(metric) {
  if (!metric || metric.unavailable) return metric?.unavailable ? 'unavailable' : '—';
  const { calls, work, lookup, other, retries, failed, seconds, budget, over } = metric;
  const time = `${seconds ?? 'n/a'}${budget?.seconds === undefined ? 's (budget n/a)' : `/${budget.seconds}s`}`;
  const used = (value, kind) => `${value}${budget ? '/' + budget[kind] : ''} ${kind}`;
  const summary = `${calls} calls · ${used(work, 'work')} · ${used(lookup, 'lookup')} · ${other} other · ${failed} failed · ${retries} retries · ${time}`;
  if (over.length) return 'OVER ' + over.join(' · ') + ' · ' + summary;
  return (budget ? 'OK ' : metric.referenced ? 'OK (partial ref) ' : 'no ref · ') + summary;
}
