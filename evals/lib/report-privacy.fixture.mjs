// Made-up private values only. None of these belongs to a real person or account.
export const PRIVATE = {
  email: 'jane.roe@example.com',
  phone: '(415) 555-0132',
  token: 'ghp_' + 'A1b2'.repeat(9),
  home: '/Users/janeroe/Documents/tax.pdf',
  form: 'Marigold Thistlewood',
};

// Everything pattern redaction can find, and everything only dropping the field can remove.
const found = `mail ${PRIVATE.email} call ${PRIVATE.phone} token ${PRIVATE.token} file ${PRIVATE.home}`;
const all = `${found} name ${PRIVATE.form}`;
const run = '/Users/janeroe/evals/run-1';

export const privateRecords = [{ kind: 'submit', route: '/form', result: 'saved', fields: { name: PRIVATE.form }, query: { q: PRIVATE.email } }];

export function privateAttempt() {
  return {
    id: 'task', page: 'tasks', engine: 'test', attempt: 1, command: 'task.list', status: 'fail', seconds: 2,
    reply: all, transcript: all, failedDetail: { tools: [all] }, model: 'test-model',
    error: found, captureError: found, supplementError: found, traceError: found, compatibilityNote: found,
    compatibility: { status: 'requested-only', model: 'test-model', reason: found },
    checks: [{ name: 'reply', pass: false, detail: `reply: ${all}`, publicDetail: 'reply' }, { name: 'task', pass: false, detail: found }],
    approvals: [{ kind: 'approved', via: 'button', matched: true, text: all, button: all }],
    fixtureEvidence: [{ id: 'baseline', status: 'failed', detail: [{ name: 'task', pass: false, detail: found }] },
      { id: 'owner:approval-card', status: 'verified', detail: { kind: 'approved', via: 'button', matched: true, text: all } }],
    gaps: [{ code: 'e', category: 'App problem', evidence: found, fix: 'Check the task.' }],
    browserRecords: privateRecords, fixtureErrors: [found],
    trace: `${run}/traces/task-test-1/trace.md`, shots: [`${run}/shots/task.png`],
    captures: [{ file: `${run}/cases/task/capture-app/main.webm`, bytes: 3 }],
    batch: 1, batchPosition: 1, session: 1, reset: { status: 'failed', leftovers: [found] },
  };
}

export const privateOptions = ['--suite', 'demo', '--summary', '--data-root', '/Users/janeroe/My Evals', `--ainsep-repo=${PRIVATE.home}`];
export const privateRunDir = run;
