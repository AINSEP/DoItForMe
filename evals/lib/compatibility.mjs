import { catalogCleanupFailure } from './failure.mjs';
import { readToolEvents } from './invoke-metrics.mjs';
import { repliesSince } from './db.mjs';
import { isGradable } from './outcome.mjs';

const present = (value) => typeof value === 'string' && value.trim().length > 0;
const missing = (reason) => ({ status: 'missing', reason });
const incomplete = (reason) => ({ status: 'incomplete', reason });

// Jini fills these status labels from a runtime frame; 'starting_model' only echoes the request.
const RECEIPT_LABELS = new Set(['model', 'initializing', 'observed_model', 'model_switch']);
// Runtimes append context-window variants such as "[1m]" to the model id on some frames only.
const bare = (id) => id.replace(/\[[^\]]*\]$/u, '');

function receipts(events) {
  return events.filter(({ event, data }) => event === 'agent' && data?.type === 'status' &&
    RECEIPT_LABELS.has(data.label) && present(data.model)).map(({ data }) => bare(data.model));
}

function checkModel(events, selection) {
  if (!selection?.configured || !present(selection.requested)) return missing('No concrete configured model selection.');
  const proof = { model: selection.requested, engine: selection.family };
  const reported = receipts(events);
  if (!reported.length) {
    return { status: 'requested-only', ...proof, reason: 'Runtime sent no model receipt; only the requested model is known.' };
  }
  const accepted = new Set([selection.requested, selection.resolvedId].filter(present).map(bare));
  if (!reported.every((id) => accepted.has(id))) return incomplete('Runtime model differs from the requested model.');
  return { status: 'verified', ...proof };
}

function matchesEngine(selection, launch, reply) {
  return present(selection?.family) && launch?.agentId === selection.family && reply.agent_id === selection.family;
}

export function verifyTurn({ selection, reply, events, source, expectsCancel }) {
  if (source !== 'eval-host' || !present(reply?.run_id)) return missing('No trusted run evidence.');
  if (!Array.isArray(events)) return missing('No host events.');
  const run = events.filter((event) => event?.runId === reply.run_id);
  const start = run.findIndex(({ event }) => event === 'start');
  if (start < 0) return missing('No launch observed for this reply.');
  if (!matchesEngine(selection, run[start].data, reply)) {
    return incomplete('Engine family differs from the requested engine.');
  }
  const end = run.findIndex(({ event }) => event === 'end');
  if (!settled(run, start, end, expectsCancel)) return incomplete('No verified successful process exit.');
  if (!completed(reply, expectsCancel)) return missing('No completed assistant output.');
  return checkModel(run.slice(start, end), selection);
}

// A turn the case stops on purpose may end canceled, with no text yet.
function completed(reply, expectsCancel) {
  if (expectsCancel && reply.run_status === 'canceled') return true;
  return reply.run_status === 'succeeded' && present(reply.content);
}

function settled(run, start, end, expectsCancel) {
  if (end <= start || run.filter(({ event }) => event === 'start' || event === 'end').length !== 2) return false;
  const data = run[end].data;
  if (expectsCancel && data?.status === 'canceled') return true;
  return data?.status === 'succeeded' && data.code === 0 && data.signal == null;
}

export function verifyTurns({ windows, replies, events, source }) {
  if (!windows.length) return missing('No submitted turn.');
  const seen = new Set();
  let unproven;
  for (const [index, window] of windows.entries()) {
    const check = verifyWindow({ window, next: windows[index + 1], replies, events, source, seen });
    if (!isGradable(check)) return { ...check, turn: index + 1 };
    if (check.status === 'requested-only') unproven ??= { ...check, turn: index + 1 };
  }
  return unproven ?? { status: 'verified' };
}

function verifyWindow({ window, next, replies, events, source, seen }) {
  const until = window.until ?? next?.since ?? Infinity;
  const rows = replies.filter(({ created_at }) => created_at >= window.since && created_at < until);
  if (rows.length !== (window.submissions ?? 1)) return missing('Missing or ambiguous replies.');
  let unproven;
  for (const reply of rows) {
    if (seen.has(reply.run_id)) return missing('Repeated run evidence.');
    seen.add(reply.run_id);
    const check = verifyTurn({ selection: window.selection, expectsCancel: window.expectsCancel, reply, events, source });
    if (!isGradable(check)) return check;
    if (check.status === 'requested-only') unproven ??= check;
  }
  return unproven ?? { status: 'verified' };
}

// Only the isolated host observer and saved assistant rows supply evidence. Never
// infer the runtime from the picker label, a tool result or the assistant's prose.
export async function caseCompatibility({ dataDir, since, drive }, read = readToolEvents, saved = repliesSince) {
  try {
    return verifyTurns({ windows: drive.turnWindows, replies: saved({ dataDir, since }),
      events: await read(dataDir), source: 'eval-host' });
  } catch (error) {
    return missing(catalogCleanupFailure('read runtime verification evidence', error));
  }
}
