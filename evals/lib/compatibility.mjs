// U1 compatibility evidence for one turn, in order: host/admission, dispatch,
// completed receipt, behavior. Receipts are normalized metadata from the shared
// Jini proof path with source provenance; this module never opens a database.

export const reasonCodes = Object.freeze({
  hostUnreachable: 'host_unreachable',
  hostHttpError: 'host_http_error',
  hostRedirect: 'host_redirect',
  policyDenied: 'policy_denied',
  modelUnconfigured: 'model_unconfigured',
  dispatchMissing: 'dispatch_missing',
  dispatchIncomplete: 'dispatch_incomplete',
  receiptMissing: 'receipt_missing',
  receiptMismatched: 'receipt_mismatched',
  receiptAmbiguous: 'receipt_ambiguous',
});

const DETAIL_MAX = 160;

function bounded(code, detail) {
  const text = String(detail ?? '').replace(/\s+/gu, ' ').trim().slice(0, DETAIL_MAX);
  return { code, detail: text };
}

const sameId = (a, b) => typeof a === 'string' && a.length > 0 && a === b;

export function hostReadiness({ status } = {}) {
  if (!Number.isInteger(status)) return { ok: false, stage: 'host', reason: bounded(reasonCodes.hostUnreachable, 'no HTTP response') };
  if (status >= 300 && status < 400) return { ok: false, stage: 'host', reason: bounded(reasonCodes.hostRedirect, `HTTP ${status} redirect is not readiness`) };
  if (status < 200 || status >= 300) return { ok: false, stage: 'host', reason: bounded(reasonCodes.hostHttpError, `HTTP ${status}`) };
  return { ok: true, stage: 'host', status };
}

const supportedEngines = new Set(['codex', 'claude', 'agy', 'opencode']);

function configuredProviderModel(model, configuredModels) {
  return typeof model === 'string' && /^[^/\s]+\/[^/\s]+$/u.test(model)
    && !/(?:-free$|\/beam[- ]free)/iu.test(model)
    && Array.isArray(configuredModels) && configuredModels.includes(model);
}

export function policyAdmission({ allowed, engine, model, configuredModels } = {}) {
  if (allowed !== true || !supportedEngines.has(engine)) {
    return { ok: false, stage: 'policy', reason: bounded(reasonCodes.policyDenied, 'engine is unsupported or disallowed') };
  }
  if (engine === 'opencode' && !configuredProviderModel(model, configuredModels)) {
    return { ok: false, stage: 'policy', reason: bounded(reasonCodes.modelUnconfigured, 'opencode needs a configured provider model') };
  }
  return { ok: true, stage: 'policy' };
}

export function admission({ host, policy } = {}) {
  const ready = hostReadiness(host);
  if (!ready.ok) return { ...ready, dispatch: 'unobserved', receipt: 'unobserved', behavior: 'unobserved' };
  const allowed = policyAdmission(policy);
  if (!allowed.ok) return { ...allowed, dispatch: 'unobserved', receipt: 'unobserved', behavior: 'unobserved' };
  return { ok: true, stage: 'policy', dispatch: 'pending', receipt: 'pending', behavior: 'pending' };
}

function modelArguments(argv) {
  const values = [];
  for (let index = 0; index < argv.length; index++) {
    const value = argv[index];
    if (value === '--') break;
    if (typeof value !== 'string') continue;
    if (value === '--model' || value === '-m') {
      const next = argv[index + 1];
      if (typeof next === 'string' && !next.startsWith('-')) { values.push(next); index++; }
      else values.push('');
    } else if (value.startsWith('--model=')) {
      values.push(value.slice('--model='.length));
    }
  }
  return values;
}

export function dispatchEvidence({ intent = {}, observed } = {}) {
  const requested = { executableFamily: intent.executableFamily, model: intent.model };
  if (!observed) {
    return { status: 'missing', requested, spawn: 'missing', exit: 'missing', stop: 'not-requested', settlement: 'missing',
      reason: bounded(reasonCodes.dispatchMissing, 'no engine invocation') };
  }
  const argv = Array.isArray(observed.argv) ? observed.argv : [];
  const models = modelArguments(argv);
  const observedModel = models.length === 1 ? models[0] : null;
  const executableFamily = observed.executableFamily;
  const cliVersion = typeof observed.cliVersion === 'string' ? observed.cliVersion.trim() : '';
  const spawn = observed.spawn === 'observed' ? 'observed' : 'missing';
  const exit = observed.exit === 'observed' ? 'observed' : 'missing';
  const stop = observedStop(observed.stop);
  const base = { requested, executableFamily, observedModel, cliVersion, spawn, exit, stop };
  return { ...base, ...dispatchSettlement(base, models) };
}

function observedStop(stop) {
  return stop === 'observed' || stop === 'not-requested' ? stop : 'unverified';
}

function invocationIssue({ executableFamily, requested, cliVersion, spawn }) {
  if (!positive(executableFamily) || !sameId(executableFamily, requested.executableFamily)) {
    return `wrong executable family ${executableFamily ?? 'unknown'}`;
  }
  if (!cliVersion) return 'installed CLI version not observed';
  if (spawn !== 'observed') return 'no child spawn';
}

function modelIssue(models, requestedModel) {
  if (models.length > 1) return `${models.length} model flags`;
  if (!models.length) return 'no requested model flag';
  const [model] = models;
  if (!positive(model)) return 'blank requested model';
  if (!sameId(model, requestedModel)) return 'observed model differs from requested model';
}

function dispatchSettlement(base, models) {
  const issue = invocationIssue(base);
  if (issue) return { status: 'missing', settlement: 'missing', reason: bounded(reasonCodes.dispatchMissing, issue) };
  const mismatch = modelIssue(models, base.requested.model);
  const exited = base.exit === 'observed';
  if (mismatch) return { status: 'incomplete', settlement: exited ? 'exited' : 'running', reason: bounded(reasonCodes.dispatchIncomplete, mismatch) };
  if (!exited) return { status: 'incomplete', settlement: 'running', reason: bounded(reasonCodes.dispatchIncomplete, 'child has not exited') };
  if (base.stop === 'unverified') return { status: 'observed', settlement: 'unverified', reason: bounded(reasonCodes.dispatchIncomplete, 'stop is unverified') };
  return { status: 'observed', settlement: 'verified' };
}

function positive(output) {
  return typeof output === 'string' && output.trim().length > 0;
}

function receiptKey(row) {
  return JSON.stringify([row.appRunId ?? null, row.turnId ?? null, row.nativeSessionId ?? null, row.userParentId ?? null,
    row.provider ?? null, row.model ?? null, row.completed === true, row.output ?? null, row.final === true]);
}

function dedupe(rows) {
  const grouped = new Map();
  for (const row of rows) {
    const key = receiptKey(row);
    const entry = grouped.get(key);
    if (entry) entry.sources.add(row.source);
    else grouped.set(key, { row, sources: new Set([row.source]) });
  }
  return [...grouped.values()];
}

export function classifyReceipt({ expected = {}, requested = {}, receipts = [], approvedSources } = {}) {
  const approved = Array.isArray(approvedSources)
    ? approvedSources.filter((source) => typeof source === 'string' && source.trim()) : [];
  if (approved.length === 0 || approved.length !== approvedSources.length) {
    return { status: 'missing', reason: bounded(reasonCodes.receiptMissing, 'approved receipt sources are not configured') };
  }
  const eligible = scopedReceipts(receipts, expected);
  if (typeof eligible === 'string') return { status: 'missing', reason: bounded(reasonCodes.receiptMissing, eligible) };
  return trustedReceipt(eligible, approved, requested);
}

function scopedReceipts(receipts, expected) {
  const all = Array.isArray(receipts) ? receipts.filter((row) => row && typeof row === 'object') : [];
  const byRun = all.filter((row) => sameId(row.appRunId, expected.appRunId) && sameId(row.turnId, expected.turnId));
  const bySession = byRun.filter((row) => sameId(row.nativeSessionId, expected.nativeSessionId));
  const eligible = bySession.filter((row) => sameId(row.userParentId, expected.userParentId));
  if (eligible.length) return eligible;
  const sameSession = all.some((row) => sameId(row.nativeSessionId, expected.nativeSessionId));
  const why = !byRun.length
    ? sameSession ? 'only an earlier turn receipt on this session' : 'no receipt for this app run and turn'
    : !bySession.length ? 'receipt is for another native session' : 'receipt has a stale or wrong user parent';
  return why;
}

function trustedReceipt(eligible, approved, requested) {
  // Only trusted, nonblank sources are evidence; filter before dedupe so untrusted duplicates or
  // competing finals cannot merge with or outvote trusted receipts.
  const trusted = eligible.filter((row) => typeof row.source === 'string' && row.source.trim() && approved.includes(row.source));
  if (!trusted.length) {
    return { status: 'missing', reason: bounded(reasonCodes.receiptMissing, 'no trusted receipt source') };
  }
  const unique = dedupe(trusted);
  const finals = unique.filter(({ row }) => row.final === true);
  const candidates = finals.length ? finals : unique;
  if (candidates.length > 1) {
    return { status: 'ambiguous', reason: bounded(reasonCodes.receiptAmbiguous, `${candidates.length} competing final receipts`) };
  }
  return completeReceipt(candidates[0], requested);
}

function completeReceipt({ row, sources }, requested) {
  const provenance = [...sources].filter(Boolean).sort();
  if (row.completed !== true) return { status: 'missing', provenance, reason: bounded(reasonCodes.receiptMissing, 'assistant response is not completed') };
  if (!positive(row.output)) return { status: 'missing', provenance, reason: bounded(reasonCodes.receiptMissing, 'no positive output') };
  if (!row.provider || !row.model) return { status: 'missing', provenance, reason: bounded(reasonCodes.receiptMissing, 'provider/model not observed') };
  const observed = { provider: row.provider, model: row.model };
  if (row.provider !== requested.provider || row.model !== requested.model) {
    return { status: 'mismatched', observed, provenance,
      reason: bounded(reasonCodes.receiptMismatched, `${row.provider}/${row.model} is not ${requested.provider ?? '?'}/${requested.model ?? '?'}`) };
  }
  return { status: 'exact', observed, provenance, completedOutput: row.output };
}

export function behaviorVerdict({ assertion, completedOutput } = {}) {
  if (!positive(completedOutput)) return { status: 'unobserved', pass: undefined };
  const pass = typeof assertion === 'function' ? assertion(completedOutput) : undefined;
  if (typeof pass !== 'boolean') {
    // Observe rejected asynchronous callbacks even though they cannot grade a reply.
    const error = Object.assign(new Error('A completed reply requires an assertion that returns a boolean synchronously.'), {
      code: 'invalid_behavior_assertion',
    });
    if (pass instanceof Promise) void pass.catch((cause) => { error.cause = cause; });
    throw error;
  }
  return { status: pass ? 'pass' : 'fail', pass };
}

export function turnRecord({ host, policy, dispatch, receipt, behavior } = {}) {
  const gate = admission({ host, policy });
  if (!gate.ok) {
    return { admission: { ok: false, stage: gate.stage, reason: gate.reason },
      dispatch: 'unobserved', receipt: 'unobserved', behavior: 'unobserved', compatibility: 'blocked', reason: gate.reason };
  }
  return admittedTurn(dispatch ?? {}, receipt, behavior);
}

const receiptGrades = new Set(['exact', 'mismatched', 'ambiguous']);

function verifiedReceiptStatus(dispatch, receipt) {
  if (dispatch?.status === 'observed' && dispatch.settlement === 'verified') return receipt?.status ?? 'missing';
  return 'unobserved';
}

function admittedTurn(dispatch, receipt, behavior) {
  const receiptStatus = verifiedReceiptStatus(dispatch, receipt);
  const reason = dispatch.reason ?? receipt?.reason;
  return {
    admission: { ok: true },
    dispatch: dispatch.status ?? 'missing',
    receipt: receiptStatus,
    behavior: behavior?.status ?? 'unobserved',
    compatibility: receiptGrades.has(receiptStatus) ? receiptStatus : 'missing',
    ...(dispatch.settlement ? { settlement: dispatch.settlement } : {}),
    ...(reason ? { reason } : {}),
  };
}

export function compatibilityExit({ required, compatibility } = {}) {
  return required && compatibility !== 'exact' ? 1 : 0;
}

export function countsForPassRate({ behavior } = {}) {
  return behavior === 'pass' || behavior === 'fail';
}

export function preserveBehavior({ behavior, capture } = {}) {
  if (behavior === 'pass' || behavior === 'fail') return behavior;
  return capture === 'failed' ? 'infrastructure' : 'unobserved';
}

export function stopOutcome({ requested, verified } = {}) {
  if (!requested) return 'not-requested';
  return verified ? 'verified' : 'infrastructure';
}
