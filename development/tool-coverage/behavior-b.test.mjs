import assert from 'node:assert/strict';
import { after, before } from 'node:test';
import { DatabaseSync } from 'node:sqlite';
import { join } from 'node:path';
import { PDFDocument } from 'pdf-lib';
import { createFixture, waitForRecordHref, expectRecordHref } from './fixture.mjs';
import { coverageTests } from './record.mjs';

const test = coverageTests(process.env.DIFM_COVERAGE_EVIDENCE);
let fixture;

before(async () => {
  fixture = await createFixture();
  await fixture.page.evaluate(() => {
    const start = window.difm.chat.agUiHttp;
    window.coverageCards = [];
    window.difm.chat.agUiHttp = async ({ input, signal }) => {
      // Attach only a user-selected reference, as an ordinary message would.
      if (window.coverageReference) input.messages[0].content += '\n' + window.coverageReference;
      const response = await start({ input, signal });
      if (!response.ok) return response;
      // Observe the real approval surface without changing the fixture's stream.
      const reader = response.clone().body.pipeThrough(new TextDecoderStream()).getReader();
      void (async () => {
        let buffer = '';
        while (true) {
          const { value, done } = await reader.read();
          if (done) break;
          buffer += value;
          let end;
          while ((end = buffer.indexOf('\n\n')) !== -1) {
            const frame = buffer.slice(0, end);
            buffer = buffer.slice(end + 2);
            const line = frame.split('\n').find((row) => row.startsWith('data: '));
            if (!line) continue;
            const event = JSON.parse(line.slice(6));
            if (event.name !== 'difm.ext.mcp-ui') continue;
            const { uri, text } = event.value.resource ?? {};
            if (!uri?.startsWith('ui://difm/approval/')) continue;
            const id = /"__exchangeId"\s*:\s*"([a-f0-9-]+)"/u.exec(text)?.[1];
            if (!id) continue; // Settled card, not a pending approval.
            const document = new DOMParser().parseFromString(text, 'text/html');
            window.coverageCards.push({ id, threadId: input.threadId, text: document.body.textContent });
          }
        }
      })().catch((error) => { window.coverageCardError = String(error); });
      return response;
    };
  });
});

after(async () => { await fixture?.close(); });

function row(sql, ...params) {
  const db = new DatabaseSync(join(fixture.host.profile, 'app.db'), { readOnly: true, timeout: 5000 });
  try {
    const value = db.prepare(sql).get(...params);
    return value && { ...value };
  } finally { db.close(); }
}

const mcp = ({ call }) => ({
  get: (command, input = {}) => call('execute_delegated_tool', { toolId: command, input }),
  invoke: (command, input = {}) => call('execute_delegated_tool', { toolId: command, input }),
  approved: async (command, input, text, beforeDecision = () => {}) => {
    const operation = call('execute_delegated_tool', { toolId: command, input });
    const pending = fixture.page.waitForFunction(() => window.coverageCards.length || window.coverageCardError, null, { timeout: 7000 });
    const first = await Promise.race([
      operation.then((result) => ({ result })),
      pending.then((handle) => handle.dispose()).then(() => ({})),
    ]);
    if ('result' in first) assert.fail(command + ' did not ask for confirmation: ' + JSON.stringify(first.result));
    const card = await fixture.page.evaluate(() => window.coverageCards.shift());
    let decision = 'cancel';
    try {
      assert(card, await fixture.page.evaluate(() => window.coverageCardError));
      for (const value of text) assert(card.text.includes(value), command + ' approval is missing ' + value);
      await beforeDecision();
      decision = 'confirm';
    } finally {
      if (card) await fixture.page.evaluate(({ id, threadId, decision }) => window.difm.chat.approvals.recordDecision({
        conversationId: threadId, answer: { __exchangeId: id, decision },
      }), { ...card, decision });
      await operation;
    }
    return operation;
  },
});

const task = (id) => ({ id });
const job = (title, role = 'Printmaker') => ({
  typeId: 'job-application', title, fields: { company: 'Coverage Studio', role },
});
const taskStatus = (id) => row('SELECT status FROM tasks WHERE id=?', id).status;

async function answerSigningChoice(operation, expected, answer) {
  const next = fixture.page.waitForFunction(() => window.coverageCards.length || window.coverageCardError, null, { timeout: 7000 });
  const first = await Promise.race([operation.then((result) => ({ result })), next.then((handle) => handle.dispose()).then(() => ({}))]);
  assert.ok(!('result' in first), 'The signing question did not open a choice card.');
  const card = await fixture.page.evaluate(() => window.coverageCards.shift());
  assert.ok(card && card.text.includes(expected));
  const delivered = await fixture.page.evaluate(({ id, threadId, answer }) => window.difm.chat.approvals.recordDecision({
    conversationId: threadId, answer: { __exchangeId: id, ...answer },
  }), { ...card, answer });
  assert.equal(delivered.delivered, true);
}

async function reopenSignedCopy(invoke, signedCopy) {
  const { opened } = await invoke('pdf.open', { id: `PDF:${signedCopy.id}` });
  assert.equal(opened.id, signedCopy.id);
  assert.equal(opened.name, signedCopy.name);
  assert.equal(opened.signed, true);
  await waitForRecordHref(fixture, '/pdfs/' + signedCopy.id);
}

test('PDF autofill asks for unknown values and artwork, reopens the signed copy, and can start a fresh draft',
  ['pdf.ask_field_value', 'pdf.create_signature', 'pdf.fill_fields', 'pdf.fill_and_sign', 'pdf.open', 'pdf.new_signing_draft'], async () => {
    const pdf = await PDFDocument.create();
    pdf.addPage().drawText('Autofill agreement');
    const { ids: [id] } = await fixture.page.evaluate(async (bytes) => {
      const result = await window.difm.library.drop({ files: [new File([new Uint8Array(bytes)], 'Autofill agreement.pdf', { type: 'application/pdf' })] });
      await window.difm.pdf.share({ id: result.ids[0], shared: true });
      return result;
    }, [...await pdf.save()]);
    const source = row('SELECT id, sha256 FROM library_items WHERE id=?', id);
    const draft = () => JSON.parse(row('SELECT data FROM pdf_signing_drafts WHERE source_id=?', id).data);
    const audit = () => row('SELECT source_sha256, signed_id FROM pdf_signing_audit WHERE source_id=?', id);
    const fields = ['text', 'date', 'signature', 'initials'].map((kind, index) => ({ kind, page: 1, signer: 'Sam Rivera', required: true,
      x: 0.2, y: 0.2 + index * 0.10, width: 0.4, height: 0.06, ...(index === 0 && { label: 'Address' }) }));
    await fixture.page.evaluate(({ id, fields }) => window.difm.pdf.signing.update({ id, revision: 0, change: { action: 'add', fields } }), { id, fields });
    await fixture.turn(async (turn) => {
      const { get, invoke, approved } = mcp(turn);
      const { revision, fields: [address, date] } = await get('pdf.signing_state', { id });
      const question = invoke('pdf.ask_field_value', { id, revision, fieldId: address.id });
      await answerSigningChoice(question, 'Address', { __typedAnswer: '100 Example St' });
      const answered = await question;
      assert.deepEqual(answered, { status: 'answered', fieldId: address.id, value: '100 Example St' });
      assert.ok(draft().fields.every(({ value }) => !value));

      const adopted = invoke('pdf.create_signature', { id, revision });
      await answerSigningChoice(adopted, 'Create your signature once', { choice: 'create' });
      await waitForRecordHref(fixture, '/pdfs/' + id);
      const dialog = fixture.page.getByRole('dialog', { name: 'Create your signature once' });
      await dialog.getByLabel('Full name').fill('Sam Rivera');
      await dialog.getByRole('button', { name: 'Save signature and continue' }).click();
      assert.deepEqual(await adopted, { status: 'saved' });

      const ready = await get('pdf.signing_state', { id });
      assert.equal(ready.savedSigner, 'Sam Rivera');
      const fill = (revision) => invoke('pdf.fill_fields', { id, revision, values: [{ fieldId: address.id, value: answered.value }] });
      const beforeFill = draft();
      assert.ok(beforeFill.fields.every(({ value }) => !value));
      const pending = fixture.page.waitForFunction(() => window.coverageCards.length || window.coverageCardError, null, { timeout: 7000 });
      const first = await Promise.race([
        fill(ready.revision).then((result) => ({ result })),
        pending.then((handle) => handle.dispose()).then(() => ({})),
      ]);
      assert.ok('result' in first, 'Filling a draft should complete without an approval card.');
      assert.deepEqual(await fixture.page.evaluate(() => window.coverageCards), []);
      assert.equal(first.result.revision, ready.revision + 1);
      assert.equal(draft().fields[0].label, 'Address');
      assert.equal(draft().fields[0].value.text, '100 Example St');

      await invoke('undo.apply');
      const undone = draft();
      assert.equal(undone.revision, first.result.revision + 1);
      assert.deepEqual(undone.fields, beforeFill.fields);
      const filled = await fill(undone.revision);
      assert.equal(draft().fields[0].value.text, '100 Example St');
      const formattedDate = '12/09/2026';
      const signed = await approved('pdf.fill_and_sign', { id, revision: filled.revision, values: [{ fieldId: date.id, value: '2026-12-09' }] },
        ['100 Example St', formattedDate, 'Sam Rivera', 'SR'], () => {
          assert.equal(audit(), undefined);
          assert.ok(draft().fields.slice(1).every(({ value }) => !value));
        });
      assert.ok(signed.signedCopy.signed);
      await reopenSignedCopy(invoke, signed.signedCopy);
      assert.deepEqual(draft().fields.map(({ value }) => value.kind), ['text', 'text', 'mark', 'mark']);
      assert.equal(draft().fields[1].value.text, formattedDate);
      assert.deepEqual(audit(), { source_sha256: source.sha256, signed_id: signed.signedCopy.id });
      assert.deepEqual(row('SELECT id, sha256 FROM library_items WHERE id=?', id), source);
      assert.notEqual(row('SELECT sha256 FROM library_items WHERE id=?', signed.signedCopy.id).sha256, source.sha256);
      const copy = row('SELECT id, sha256 FROM library_items WHERE id=?', signed.signedCopy.id);
      // Finishing advances the revision, but neither revision can reopen the signed draft.
      for (const attemptedRevision of [filled.revision, signed.revision]) {
        const refused = await turn.callRaw('execute_delegated_tool', { toolId: 'pdf.fill_fields',
          input: { id, revision: attemptedRevision, values: [{ fieldId: date.id, value: formattedDate }] } });
        assert.equal(refused.isError, true);
        assert.equal(refused.content[0].text,
          '[DIFM_INPUT] Cannot run operation pdf.fill_fields. This PDF is already signed. Open the signed copy, or start a new draft to sign again.');
      }
      const fresh = await invoke('pdf.new_signing_draft', { id, revision: signed.revision });
      assert.deepEqual(fresh, { revision: signed.revision + 1, fields: [] });
      assert.deepEqual(draft(), { revision: fresh.revision, fields: [], appearances: {} });
      assert.deepEqual(await get('pdf.signing_state', { id }).then(({ revision, fields, signedCopy, savedSigner }) => ({
        revision, fields, signedCopy, savedSigner,
      })), { revision: fresh.revision, fields: [], signedCopy: undefined, savedSigner: 'Sam Rivera' });
      assert.deepEqual(row('SELECT id, sha256 FROM library_items WHERE id=?', id), source);
      assert.deepEqual(row('SELECT id, sha256 FROM library_items WHERE id=?', copy.id), copy);
      assert.deepEqual(audit(), { source_sha256: source.sha256, signed_id: copy.id });
    });
  });

test('Find, open, edit, undo and trash a specific to-do without touching its neighbor',
  ['task.types', 'task.create', 'task.list', 'task.get', 'task.open', 'task.context', 'task.update', 'task.delete'], async () => {
    let picked, spare;
    const title = 'Coverage print pickup';
    const due = new Date(Date.now() + 3 * 86_400_000).toISOString().slice(0, 10);
    await fixture.turn(async (turn) => {
      const { get, invoke } = mcp(turn);
      const types = await get('task.types');
      const todo = types.find(({ id }) => id === 'to-do');
      assert.equal(todo.name, 'To-do');
      assert(todo.fields.some(({ key }) => key === 'due-date'));
      const application = types.find(({ id }) => id === 'job-application');
      assert(application.trackerImport);
      assert(application.humanStatuses.includes('follow-up'));
      picked = await invoke('task.create', { title, due, priority: 'high' });
      spare = await invoke('task.create', { title: title + ' backup', priority: 'low' });
      const found = await get('task.list', { query: title, typeId: 'to-do', status: 'open' });
      assert.equal(found.total, 2);
      assert.deepEqual(found.rows.map(({ id }) => id).sort(), [picked.id, spare.id].sort());
      const upcoming = await get('task.list', { query: title, due: 'next-7-days' });
      assert.deepEqual(upcoming.rows.map(({ id }) => id), [picked.id]);
      const saved = await get('task.get', task(picked.id));
      assert.equal(saved.task.title, title);
      assert.equal(saved.task.fields['due-date'], due);
      assert.equal(saved.task.fields.priority, 'high');
      const backup = await invoke('task.open', task(spare.id));
      expectRecordHref(fixture, backup.href, '/tasks?task=' + spare.id);
      const opened = await invoke('task.open', task(picked.id));
      expectRecordHref(fixture, opened.href, '/tasks?task=' + picked.id);
      await waitForRecordHref(fixture, '/tasks?task=' + picked.id);
    });
    await fixture.turn(async (turn) => {
      const { get, invoke, approved } = mcp(turn);
      const context = await get('task.context');
      assert.equal(context.page, 'tasks');
      assert.equal(context.recordId, picked.id);
      assert.equal(context.attempt, null);
      await invoke('task.update', { id: picked.id, title: 'Coverage restored print pickup', fields: { notes: 'Collect at side door.' } });
      const amended = (await get('task.get', task(picked.id))).task;
      assert.equal(amended.title, 'Coverage restored print pickup');
      assert.equal(amended.fields.notes, 'Collect at side door.');
      assert.equal(amended.fields['due-date'], due);
      assert.deepEqual((await get('task.get', task(spare.id))).task, { ...spare, slug: 'coverage-print-pickup-backup' });
      await turn.call('execute_delegated_tool', { toolId: 'undo.apply', input: {} });
      assert.equal((await get('task.get', task(picked.id))).task.title, title);
      assert.equal((await get('task.get', task(picked.id))).task.fields.notes, undefined);
      await approved('task.delete', task(picked.id), [title], () => {
        assert.equal(row('SELECT id FROM trash_items WHERE record_id=?', picked.id), undefined);
      });
      assert.equal(row('SELECT record_id FROM trash_items WHERE record_id=?', picked.id).record_id, picked.id);
      assert.deepEqual((await get('task.list', { query: title })).rows.map(({ id }) => id), [spare.id]);
      assert.deepEqual((await get('task.get', task(spare.id))).task, { ...spare, slug: 'coverage-print-pickup-backup' });
    }, { workspace: { page: 'tasks', recordId: picked.id } });
  });

test('Task list finds a timestamp deadline entered through the task editor bridge', ['task.list'], async () => {
  const task = await fixture.page.evaluate(() => window.difm.tasks.create({
    title: 'Fixture dated delivery', fields: { 'due-date': '2030-05-12T02:00:00Z' },
  }));
  await fixture.turn(async (turn) => {
    const { get } = mcp(turn);
    const filter = { query: task.title, timeZone: 'America/Los_Angeles' };
    const due = await get('task.list', { ...filter, due: '2030-05-11' });
    assert.equal(due.total, 1);
    assert.deepEqual(due.rows.map(({ id }) => id), [task.id]);
    assert.equal((await get('task.list', { ...filter, due: 'none' })).total, 0);
  });
});

test('Task creation reports conflicting date inputs before saving', ['task.create'], () => fixture.turn(async (turn) => {
  const { get, invoke } = mcp(turn);
  const title = 'Fixture conflicted delivery';
  await assert.rejects(invoke('task.create', { title, due: '2030-05-12', fields: { 'due-date': '2030-05-14' } }),
    /DIFM_INPUT.*Supply one value for due-date/u);
  assert.equal((await get('task.list', { query: title })).total, 0);
}));

test('Task updates accept the same date and priority shortcuts as creation', ['task.update'], () => fixture.turn(async (turn) => {
  const { get, invoke } = mcp(turn);
  const task = await invoke('task.create', { title: 'Fixture stamp pickup', fields: { notes: 'Use the counter' }, priority: 'normal' });
  await invoke('task.update', { id: task.id, due: '2030-05-12', priority: 'high' });
  await assert.rejects(invoke('task.update', { id: task.id, due: '2030-05-13', fields: { 'due-date': '2030-05-14' } }),
    /DIFM_INPUT.*Supply one value for due-date/u);
  const result = await get('task.get', { id: task.id });
  assert.equal(result.task.fields['due-date'], '2030-05-12');
  assert.equal(result.task.fields.priority, 'high');
  assert.equal(result.task.fields.notes, 'Use the counter');
}));

test('Set, read, filter and clear prerequisites through the existing task commands',
  ['task.create', 'task.update', 'task.get', 'task.list', 'task.run'],
  () => fixture.turn(async (turn) => {
    const { get, invoke } = mcp(turn);
    const title = 'Coverage binding';
    const first = await invoke('task.create', { title: title + ' prerequisite' });
    const second = await invoke('task.create', { title: title + ' dependent' });
    await invoke('task.update', { id: second.id, dependencyIds: [first.id] });
    assert.deepEqual((await get('task.get', task(second.id))).task.waitsFor.map(({ id }) => id), [first.id]);
    assert.deepEqual((await get('task.list', { query: title, readiness: 'waiting' })).rows.map(({ id }) => id), [second.id]);
    await assert.rejects(invoke('task.run', { id: second.id }), /waiting for unfinished prerequisites\. Read it with task\.get/u);
    assert.equal(row('SELECT id FROM task_attempts WHERE task_id=?', second.id), undefined);
    await invoke('task.update', { id: second.id, dependencyIds: [] });
    assert.equal((await get('task.list', { query: title, readiness: 'ready' })).total, 2);
  }));

test('Keep application steps, draft revisions, activity and human status tied to one job',
  ['task.setStep', 'task.saveDraft', 'task.editDraft', 'task.log', 'task.approveDraft', 'task.confirmStatus'],
  () => fixture.turn(async (turn) => {
    const { get, invoke, approved } = mcp(turn);
    const picked = await invoke('task.create', job('Coverage studio interview'));
    const spare = await invoke('task.create', job('Coverage studio interview backup', 'Engraver'));
    const id = picked.id;
    const detail = () => get('task.get', { id });
    const backup = await get('task.get', task(spare.id));
    const notes = 'Portfolio and contact checked.';
    await invoke('task.setStep', { id, key: 'intake', state: 'done', notes });
    assert.deepEqual((await detail()).steps.find(({ key }) => key === 'intake'), { key: 'intake', state: 'done', notes, attempt: 0 });
    assert.equal((await detail()).steps.find(({ key }) => key === 'review').state, 'todo');
    const draft = await invoke('task.saveDraft', { id, kind: 'Cover letter', content: 'Original print portfolio.' });
    const other = await invoke('task.saveDraft', { id, kind: 'Cover letter', content: 'Backup print portfolio.' });
    assert.deepEqual((await detail()).artifacts.find((item) => item.id === draft.id), draft);
    const content = 'Revised print portfolio with three samples.';
    await invoke('task.editDraft', { id: draft.id, expected: draft.content, content });
    assert.equal((await detail()).artifacts.find((item) => item.id === draft.id).content, content);
    await invoke('task.log', { id, message: 'Interview coordinates checked', evidence: 'Studio room 3' });
    const event = (await detail()).events.find(({ message }) => message === 'Interview coordinates checked');
    assert.equal(event.evidence, 'Studio room 3');
    assert.equal(event.actor, 'agent');
    await approved('task.approveDraft', { id: draft.id }, ['Approve task draft', content], () => {
      assert.equal(row('SELECT state FROM task_artifacts WHERE id=?', draft.id).state, 'draft');
    });
    const artifacts = (await detail()).artifacts;
    assert.deepEqual(artifacts.find((item) => item.id === draft.id), { ...draft, content, state: 'approved' });
    assert.deepEqual(artifacts.find((item) => item.id === other.id), other);
    await approved('task.confirmStatus', { id, status: 'follow-up' }, [picked.title, 'Interview'], () => {
      assert.equal(taskStatus(id), picked.status);
    });
    assert.equal((await detail()).task.status, 'follow-up');
    assert.deepEqual(await get('task.get', task(spare.id)), backup);
  }));

test('Save scoped answers and a domain note, then import only a reviewed tracker row',
  ['task.answers', 'task.siteNotes', 'task.references', 'task.saveReference', 'task.previewTracker', 'task.confirmTracker'],
  () => fixture.turn(async (turn) => {
    const { get, invoke, approved } = mcp(turn);
    const typeId = 'job-application';
    const save = (input) => invoke('task.saveReference', input);
    await save({ kind: 'answer', key: 'Coverage hours', value: 'Weekdays', typeId });
    await save({ kind: 'answer', key: 'Coverage budget', value: 'Forty credits' });
    await save({ kind: 'answer', key: 'Coverage hours', value: 'Weekend only', typeId: 'to-do' });
    await save({ kind: 'site', domain: 'coverage.example.test', value: 'Portfolio section is on page three.' });
    await save({ kind: 'site', domain: 'backup.example.test', value: 'Backup site only.' });
    const answers = await invoke('task.answers', { typeId });
    assert.deepEqual(answers.answers.map(({ key, answer }) => [key, answer]).sort(),
      [['Coverage budget', 'Forty credits'], ['Coverage hours', 'Weekdays']]);
    const site = await invoke('task.siteNotes', { typeId, domain: 'coverage.example.test' });
    assert.equal(site.notes, 'Portfolio section is on page three.');
    const filtered = await get('task.references', { kind: 'site', query: 'page three' });
    assert.deepEqual(filtered.sites.map(({ domain, notes }) => [domain, notes]), [['coverage.example.test', site.notes]]);
    assert.deepEqual(filtered.answers, []);
    const spare = await invoke('task.create', {
      typeId, title: 'Coverage tracker existing', fields: { company: 'Coverage Press', role: 'Bookbinder' },
    });
    const preview = await invoke('task.previewTracker', {
      typeId, csv: 'Company,Role,Status\nCoverage Press,Bookbinder,New\nCoverage Press,Typesetter,New\n',
    });
    const before = () => get('task.list', { typeId, query: 'Typesetter' });
    assert.equal((await before()).total, 0);
    assert.deepEqual(preview.rows.map(({ title, duplicate }) => [title, duplicate]),
      [['Bookbinder · Coverage Press', true], ['Typesetter · Coverage Press', false]]);
    const result = await approved('task.confirmTracker', { previewId: preview.previewId }, ['Typesetter'], () => {
      assert.equal(row("SELECT count(*) AS n FROM tasks WHERE title LIKE '%Typesetter%'").n, 0);
    });
    assert.equal(result.imported, 1);
    // `duplicates` counts every row already tracked, including the one the preview marked.
    assert.equal(result.duplicates, 1);
    const imported = await before();
    assert.equal(imported.total, 1);
    assert.equal(imported.rows[0].fields.role, 'Typesetter');
    assert.equal(imported.rows[0].fields.company, 'Coverage Press');
    assert.deepEqual((await get('task.get', task(spare.id))).task, { ...spare, slug: 'coverage-tracker-existing' });
    const { href } = await invoke('task.open', task(spare.id));
    expectRecordHref(fixture, href, '/tasks?task=' + spare.id);
  }));

test('Start a real task review at the human step, refresh it and reject just that attempt',
  ['task.run', 'taskRun.refresh', 'taskRun.review'],
  () => fixture.turn(async (turn) => {
    const { get, invoke, approved } = mcp(turn);
    const chosen = await invoke('task.create', job('Coverage review proof'));
    const spare = await invoke('task.create', job('Coverage review proof backup', 'Typesetter'));
    const id = chosen.id;
    for (const key of ['intake', 'screen', 'draft']) await invoke('task.setStep', { id, key, state: 'done' });
    const draft = await invoke('task.saveDraft', { id, kind: 'Cover letter', content: 'Review my sample portfolio.' });
    const start = await approved('task.run', { id, agentId: 'claude' }, ['Run task', chosen.title, 'Claude Code']);
    assert.equal(start.state, 'waiting');
    assert.equal(start.agentId, 'claude');
    const read = async () => (await get('task.get', { id })).execution;
    const waiting = await read();
    assert.equal(waiting.attempt.attemptId, start.attemptId);
    assert.equal(waiting.attempt.runId, null);
    assert.equal(waiting.review.key, 'review');
    assert.equal(waiting.review.state, 'pending');
    assert.equal(taskStatus(id), 'waiting-on-you');
    const refreshed = await invoke('taskRun.refresh', { id, approvalId: waiting.review.approvalId });
    assert.notEqual(refreshed.review.approvalId, waiting.review.approvalId);
    assert.equal(refreshed.review.key, 'review');
    assert.equal(refreshed.attempt.attemptId, start.attemptId);
    assert.equal((await read()).review.approvalId, refreshed.review.approvalId);
    assert.equal(row('SELECT state FROM task_approvals WHERE id=?', waiting.review.approvalId).state, 'superseded');
    const rejected = await approved('taskRun.review', { id, approvalId: refreshed.review.approvalId, decision: 'reject' },
      ['Review task run', chosen.title, draft.content], () => {
        assert.equal(row('SELECT state FROM task_approvals WHERE id=?', refreshed.review.approvalId).state, 'pending');
      });
    assert.equal(rejected.attempt.attemptId, start.attemptId);
    assert.equal(rejected.attempt.state, 'rejected');
    assert.equal(rejected.review, null);
    assert.equal(taskStatus(id), 'drafting');
    assert.equal(row('SELECT state FROM task_approvals WHERE id=?', refreshed.review.approvalId).state, 'rejected');
    assert.equal(row('SELECT state FROM task_artifacts WHERE id=?', draft.id).state, 'draft');
    assert.equal(row('SELECT id FROM task_attempts WHERE task_id=?', spare.id), undefined);
    assert.equal(taskStatus(spare.id), spare.status);
  }));

test('Route to a capable plugin and review an explicit AINSEP purchase without executing it',
  ['action.route', 'action.settings', 'action.reviewBrowser'], () => fixture.turn(async (turn) => {
    const { get, invoke, approved } = mcp(turn);
    const state = await invoke('action.settings', { action: 'state' });
    assert.equal(state.enabled.plugin, true);
    assert.equal(state.enabled['browser-tab'], true);
    assert.equal((await get('browser.control_status')).provider, 'ainsep');
    assert.deepEqual(state.permissions['browser-tab'], []);
    const site = 'https://coverage.example.test/order';
    const plugin = { id: 'apply-to-jobs', tool: 'job_feed' };
    const route = await get('action.route', { plugin, site });
    assert.deepEqual(route, { choice: { mode: 'plugin', target: plugin.id, active: true, permission: 'ask' }, announcement: null });
    assert.deepEqual(await get('action.route', { plugin: { ...plugin, tool: 'unknown' }, site }), { choice: null, announcement: null });
    const action = 'Buy the sample for $10';
    const review = await approved('action.reviewBrowser', { url: site, action }, ['Browser action', site, action]);
    assert.deepEqual(review, { approved: true });
    assert.deepEqual(await invoke('action.settings', { action: 'state' }), state);
    assert.equal(await fixture.page.evaluate(() => window.coverageCards.length), 0);
  }));

test('Queue exact quotes from a shared source, inspect the evidence, create one task and dismiss another',
  ['actionItems.readSource', 'actionItems.propose', 'actionItems.list', 'actionItems.inspect', 'actionItems.weeklyTasks',
    'actionItems.decide'], async () => {
    const title = 'Coverage print planning minutes';
    const quotes = ['Ask the studio to reserve the press.', 'The sample edition will use blue paper.', 'Leave the extra proof on hold.'];
    const body = '# Planning\n\n' + quotes.join('\n');
    const [note, unshared] = await fixture.turn(async (turn) => {
      const { invoke } = mcp(turn);
      return [
        await invoke('note.create', { title, body }),
        await invoke('note.create', { title: title + ' backup', body: 'Unshared backup notes.' }),
      ];
    });
    const source = { kind: 'note', id: note.id };
    await fixture.page.evaluate((ref) => { window.coverageReference = ref; }, 'NOTE:' + note.id);
    try {
      await fixture.turn(async (turn) => {
        const { get, invoke, approved } = mcp(turn);
        const doc = await get('actionItems.readSource', { source, offset: 2 });
        assert.equal(doc.title, title);
        assert.equal(doc.text, body.slice(2));
        assert.equal(doc.nextOffset, null);
        await assert.rejects(get('actionItems.readSource', { source: { kind: 'note', id: unshared.id } }),
          /\[DIFM_TASK_SOURCE_REQUIRED\] Action Items needs a source the owner selected/u);
        const items = [
          { kind: 'todo', title: 'Reserve the coverage press', owner: 'Studio coordinator', dueDate: null, quote: quotes[0], page: null },
          { kind: 'meeting-decision', title: 'Use blue paper for the coverage edition', owner: null, dueDate: null, quote: quotes[1], page: null },
          { kind: 'todo', title: 'Hold the coverage proof', owner: null, dueDate: null, quote: quotes[2], page: null },
        ];
        const queued = await invoke('actionItems.propose', { source, items });
        assert.equal(queued.queued, 3);
        const [picked, dismiss, spare] = items.map(({ title }) => queued.items.find((item) => item.title === title));
        const pending = (id) => row('SELECT state, task_id FROM action_items WHERE id=?', id);
        for (const candidate of queued.items) assert.deepEqual(pending(candidate.id), { state: 'pending', task_id: null });
        assert.equal(row('SELECT id FROM action_items WHERE source_id=?', unshared.id), undefined);
        const list = await get('actionItems.list', { focus: picked.id });
        const entry = list.items.find(({ id }) => id === picked.id);
        assert.equal(entry.kind, 'todo');
        assert.equal(entry.quote, quotes[0]);
        assert.deepEqual(entry.source, source);
        const evidence = await invoke('actionItems.inspect', { id: picked.id, view: 'evidence' });
        assert.equal(evidence.id, picked.id);
        assert.equal(evidence.sourceTitle, title);
        assert.equal(evidence.quote, quotes[0]);
        await waitForRecordHref(fixture, '/action-items?item=' + picked.id + '&view=evidence');
        const done = await invoke('task.create', { title: 'Coverage print minutes circulated', status: 'done' });
        const day = done.updatedAt.slice(0, 10);
        const weekly = await get('actionItems.weeklyTasks', { since: day, until: day });
        assert(weekly.done.some(({ id, title, status }) => id === done.id && title === done.title && status === 'done'));
        assert.deepEqual(weekly.actionItems.find(({ id }) => id === picked.id), {
          id: picked.id, title: picked.title, status: 'pending-review', owner: items[0].owner, dueDate: null,
          path: picked.href, source: { ...source, title, path: '/notes/' + note.id },
        });
        const reviewed = await approved('actionItems.decide', { id: picked.id, approve: true },
          ['Create To-do', picked.title, quotes[0]], () => assert.equal(pending(picked.id).state, 'pending'));
        const saved = (await get('task.get', task(reviewed.taskId))).task;
        assert.equal(saved.title, picked.title);
        assert.equal(saved.fields['source-reference'], 'NOTE:' + note.id);
        assert.equal(saved.fields['source-quote'], quotes[0]);
        assert.deepEqual(pending(picked.id), { state: 'approved', task_id: reviewed.taskId });
        const dismissed = await approved('actionItems.decide', { id: dismiss.id, approve: false },
          ['Dismiss proposal?', dismiss.title, quotes[1]]);
        assert.equal(dismissed.taskId, null);
        assert.equal(row('SELECT record_id FROM trash_items WHERE record_id=?', dismiss.id).record_id, dismiss.id);
        assert.equal(row('SELECT id FROM tasks WHERE title=?', dismiss.title), undefined);
        const remaining = (await get('actionItems.list')).items.filter(({ source: ref }) => ref.id === note.id);
        assert.deepEqual(remaining.map(({ id }) => id), [spare.id]);
        assert.deepEqual(pending(spare.id), { state: 'pending', task_id: null });
      });
    } finally {
      await fixture.page.evaluate(() => { delete window.coverageReference; });
    }
  });

const scheduleRow = (id) => row('SELECT input, next_at, deleted FROM scheduler_schedules WHERE id=?', id);
const future = () => Date.now() + 7 * 86_400_000;

async function checkScheduleGrants({ get, invoke, approved }, id) {
  const db = new DatabaseSync(join(fixture.host.profile, 'app.db'), { timeout: 5000 });
  const grantId = '00000000-0000-4000-8000-000000000001';
  try {
    db.prepare(`INSERT INTO scheduler_approvals VALUES (?, ?, 'fixture', 'messaging.send', 'Fixture', '[]', 0, 1, '{}', '{}', '[]', 1)`).run(grantId, id);
  } finally { db.close(); }
  assert.equal((await get('schedule.approvals', { id })).grants[0].id, grantId);
  assert.deepEqual((await invoke('schedule.removeApproval', { id, grantId })).grants, []);
  const limit = { currency: 'USD', capMicros: 500000 };
  await approved('schedule.setSpendLimit', { id, limit }, ['Change scheduled spending', 'USD 0.500000']);
  assert.deepEqual((await get('schedule.approvals', { id })).limit, limit);
}

test('Stage, save, reschedule, run, open and trash one reminder, and pin only the chosen chat',
  ['schedule.context', 'schedule.propose', 'schedule.overview', 'schedule.list', 'schedule.create', 'schedule.update',
    'schedule.approvals', 'schedule.removeApproval', 'schedule.setSpendLimit', 'schedule.setPaused', 'schedule.run', 'schedule.history', 'schedule.openRun', 'schedule.delete', 'schedule.pin'],
  async () => {
    const [chat, spareChat] = await fixture.page.evaluate(async () => [
      (await window.difm.chat.history.create()).id, (await window.difm.chat.history.create()).id,
    ]);
    await fixture.turn(async (turn) => {
      const { get, invoke, approved } = mcp(turn);
      const context = await get('schedule.context');
      assert.equal(context.timeZone, Intl.DateTimeFormat().resolvedOptions().timeZone);
      assert(context.engines.some(({ id }) => id === 'claude'));
      assert.equal(Object.hasOwn(context, 'chats'), false);
      const name = 'Coverage press reminder';
      const text = 'Check the registration plates';
      const at = future();
      const input = { name, timezone: context.timeZone, timing: { kind: 'once', at },
        job: { kind: 'model-free', handler: 'reminder', input: { text } }, delivery: { kind: 'desktop' },
        enabled: true, catchUp: true, limits: { timeMs: 30_000, tokens: 0, costMicros: 0 } };
      const overview = () => get('schedule.overview');
      const proposal = await invoke('schedule.propose', input);
      assert.deepEqual((await overview()).proposals.find(({ id }) => id === proposal.id), { id: proposal.id, input });
      assert(!(await overview()).schedules.some((schedule) => schedule.name === name));
      const chosen = await invoke('schedule.create', { name, text, at });
      await checkScheduleGrants({ get, invoke, approved }, chosen.id);
      const spare = await invoke('schedule.create', { name: name + ' backup', text: 'Keep the spare plates', at: at + 60_000 });
      const unchanged = scheduleRow(spare.id);
      assert.deepEqual(JSON.parse(scheduleRow(chosen.id).input).timing, input.timing);
      assert.equal(scheduleRow(chosen.id).next_at, at);
      assert.deepEqual((await get('schedule.list')).schedules.find(({ id }) => id === chosen.id).input.job, input.job);
      const renamed = name + ' revised';
      const moved = { ...input, name: renamed, timing: { kind: 'daily', time: '09:30' } };
      const clock = new Intl.DateTimeFormat('en-GB', { timeZone: context.timeZone, hour: '2-digit', minute: '2-digit' });
      await invoke('schedule.update', { id: chosen.id, input: moved });
      assert.equal(JSON.parse(scheduleRow(chosen.id).input).name, renamed);
      assert.equal(clock.format(scheduleRow(chosen.id).next_at), moved.timing.time);
      await invoke('schedule.setPaused', { id: chosen.id, paused: true });
      assert.equal(scheduleRow(chosen.id).next_at, null);
      assert.equal(JSON.parse(scheduleRow(chosen.id).input).enabled, false);
      await approved('schedule.setPaused', { id: chosen.id, paused: false }, ['Resume the schedule']);
      assert.equal(clock.format(scheduleRow(chosen.id).next_at), moved.timing.time);
      await invoke('schedule.setPaused', { id: chosen.id, paused: true });
      assert.equal(JSON.parse(scheduleRow(chosen.id).input).enabled, false);
      assert.equal(scheduleRow(chosen.id).next_at, null);
      await approved('schedule.setPaused', { id: chosen.id, paused: false }, ['Resume the schedule']);
      const run = await approved('schedule.run', { id: chosen.id, wait: true }, ['Run the schedule now']);
      assert.equal(run.scheduleId, chosen.id);
      assert.equal(run.status, 'succeeded');
      assert.equal(run.trigger, 'manual');
      const history = await get('schedule.history', { id: chosen.id });
      assert.deepEqual(history.map(({ id }) => id), [run.id]);
      assert.equal(history[0].scheduleName, renamed);
      assert.deepEqual(history[0].entries, [text]);
      assert.deepEqual(await get('schedule.history', { id: spare.id }), []);
      const opened = await invoke('schedule.openRun', { cursor: history[0].cursor });
      assert.equal(opened.run.id, run.id);
      expectRecordHref(fixture, opened.path, '/schedules?run=' + history[0].cursor);
      await waitForRecordHref(fixture, '/schedules?run=' + history[0].cursor);
      await approved('schedule.delete', { id: chosen.id }, ['Move schedule to Trash?']);
      assert.equal(scheduleRow(chosen.id).deleted, 1);
      assert.equal(row('SELECT record_id FROM trash_items WHERE record_id=?', chosen.id).record_id, chosen.id);
      assert(!(await overview()).schedules.some(({ id }) => id === chosen.id));
      assert.deepEqual(scheduleRow(spare.id), unchanged);
      const pins = async () => {
        const chats = await get('chat.list');
        return [chat, spareChat].map((id) => {
          const saved = chats.find((entry) => entry.id === id);
          assert(saved, 'Missing chat ' + id);
          return saved.pinned ?? false;
        });
      };
      assert.deepEqual(await pins(), [false, false]);
      await invoke('schedule.pin', { id: chat, pinned: true });
      assert.deepEqual(await pins(), [true, false]);
      await invoke('schedule.pin', { id: chat, pinned: false });
      assert.deepEqual(await pins(), [false, false]);
    });
  });

test('List recipes, preview a Daily task digest, and save only that preview directly',
  ['schedule.recipes', 'schedule.previewRecipe', 'schedule.createFromRecipe'], async () => {
    await fixture.turn(async (turn) => {
      const { get, invoke } = mcp(turn);
      const ready = await get('schedule.recipes', {});
      const digest = ready.find(({ recipe }) => recipe.id === 'daily-task-digest');
      assert.equal(digest?.source, 'builtin');
      assert.equal(digest.enabled, true);
      assert(ready.every(({ enabled }) => enabled));
      const tasks = (await get('schedule.recipes', { category: 'tasks' })).map(({ recipe }) => recipe.id);
      assert(tasks.includes('daily-task-digest') && tasks.includes('weekly-review') && !tasks.includes('top-stories'));
      const all = await get('schedule.recipes', { includeDisabled: true });
      assert(all.length >= ready.length);
      for (const entry of all) if (!entry.enabled) assert.ok(entry.disabled?.reason, entry.recipe.id + ' has no disabled reason');

      const preview = await invoke('schedule.previewRecipe', { recipeId: 'daily-task-digest', values: { time: '07:45' } });
      assert.equal(preview.input.name, 'Daily task digest');
      assert.deepEqual(preview.input.timing, { kind: 'daily', time: '07:45' });
      assert.equal(preview.input.job.handler, 'run-prompt');
      assert.equal(preview.input.job.input.browserAccess, 'none');
      assert.deepEqual([preview.recipe.id, preview.recipe.source], ['daily-task-digest', 'builtin']);
      const decoy = await invoke('schedule.previewRecipe', { recipeId: 'weekly-review', values: { weekday: 'fri', time: '16:00' } });
      const overview = () => get('schedule.overview');
      const staged = await overview();
      assert(staged.proposals.some(({ id }) => id === preview.previewId));
      assert(staged.proposals.some(({ id }) => id === decoy.previewId));
      assert(!staged.schedules.some(({ name }) => name === 'Daily task digest' || name === 'Weekly review'));

      const saved = await invoke('schedule.createFromRecipe', { previewId: preview.previewId });
      const stored = JSON.parse(scheduleRow(saved.id).input);
      assert.deepEqual(stored.timing, { kind: 'daily', time: '07:45' });
      assert.equal(stored.recipe.id, 'daily-task-digest');
      assert.equal(stored.job.input.browserAccess, 'none');
      const settled = await overview();
      assert(!settled.proposals.some(({ id }) => id === preview.previewId));
      assert(settled.proposals.some(({ id }) => id === decoy.previewId));
      assert(!settled.schedules.some(({ name }) => name === 'Weekly review'));
      await assert.rejects(invoke('schedule.createFromRecipe', { previewId: preview.previewId }), /expired|already reviewed/iu);
    });
  });

test('Approval applies or dismisses only the named pending schedule proposal',
  ['schedule.reviewProposal'], () => fixture.turn(async (turn) => {
    const { get, invoke, approved } = mcp(turn);
    const config = (name, time) => ({ name, enabled: false, catchUp: false, timezone: 'UTC',
      timing: { kind: 'daily', time }, delivery: { kind: 'desktop' },
      job: { kind: 'model-free', handler: 'reminder', input: { text: name } },
      limits: { timeMs: 30_000, tokens: 0, costMicros: 0 } });
    const original = await invoke('schedule.create', { input: config('Water the herbs', '06:15') });
    const save = await invoke('schedule.propose', config('Water the herbs', '08:30'));
    const dismiss = await invoke('schedule.propose', config('Check the shed', '08:30'));
    const overview = () => get('schedule.overview');
    const beforeDecision = async () => {
      const visible = await fixture.page.evaluate(() => window.difm.schedules.request({ action: 'list' }));
      assert(visible.proposals.some(({ id }) => id === dismiss.id));
      assert(!visible.schedules.some(({ name }) => name === 'Check the shed'));
    };
    const saved = await approved('schedule.reviewProposal', { id: save.id, action: 'apply' },
      ['Save proposed schedule', 'Update existing schedule: Water the herbs', 'Daily at 08:30 (UTC)', 'Desktop notification'],
      async () => {
        await beforeDecision();
        assert.equal(JSON.parse(scheduleRow(original.id).input).timing.time, '06:15');
      });
    assert.equal(saved.id, original.id);
    assert.equal(saved.enabled, false);
    assert.deepEqual(JSON.parse(scheduleRow(saved.id).input).timing, { kind: 'daily', time: '08:30' });
    assert.deepEqual(await approved('schedule.reviewProposal', { id: dismiss.id, action: 'dismiss' },
      ['Dismiss schedule proposal', 'Check the shed'], beforeDecision), { id: dismiss.id, dismissed: true });
    const settled = await overview();
    assert(!settled.proposals.some(({ id }) => id === save.id || id === dismiss.id));
    assert(!settled.schedules.some(({ name }) => name === 'Check the shed'));
  }));

test('A browser-only host refuses to change native desktop background behavior',
  ['schedule.background'], () => fixture.turn(async (turn) => {
    const { get, invoke } = mcp(turn);
    const before = await get('schedule.context');
    assert.equal(before.background, undefined);
    await assert.rejects(invoke('schedule.background', { keepRunning: true, startAtLogin: true }),
      /\[DIFM_TASK_DESKTOP_REQUIRED\] Background preferences are available in the desktop app/u);
    assert.equal((await get('schedule.context')).background, undefined);
    assert.equal(await fixture.page.evaluate(() => window.coverageCards.length), 0);
  }));

test('A watch saves even when its source is unavailable, reports the failed check and leaves its neighbor alone',
  ['watch.create', 'watch.list', 'watch.update', 'watch.pause', 'watch.run_now', 'watch.delete'], () => fixture.turn(async (turn) => {
    const { get, invoke, approved } = mcp(turn);
    // The production public-feed reader refuses local addresses before doing network I/O.
    const url = 'http://localhost/coverage-feed.xml';
    const { watch: chosen, baseline } = await approved('watch.create',
      { url, name: 'Coverage print feed', everyMinutes: 1440, keywords: ['prints'] }, ['Coverage print feed', url]);
    assert.equal(baseline, false);
    const { watch: spare } = await approved('watch.create',
      { url, name: 'Coverage binding feed', everyMinutes: 1440, keywords: ['binding'] }, ['Coverage binding feed', url]);
    const unchanged = scheduleRow(spare.id);
    const read = async () => (await get('watch.list')).watches.find(({ id }) => id === chosen.id);
    const saved = await read();
    assert.equal(saved.name, 'Coverage print feed');
    assert.equal(saved.job.input.url, url);
    assert.deepEqual(saved.job.input.keywords, ['prints']);
    await approved('watch.update', { id: chosen.id, everyMinutes: 720, keywords: ['intaglio'], severity: 'urgent' }, ['Edit watch', 'intaglio']);
    const updated = await read();
    assert.equal(updated.job.input.everyMinutes, 720);
    assert.deepEqual(updated.job.input.keywords, ['intaglio']);
    assert.equal(updated.job.input.url, url);
    assert.equal(updated.severity, 'high');
    await invoke('watch.pause', { id: chosen.id, paused: true });
    assert.equal((await read()).enabled, false);
    assert.equal(scheduleRow(chosen.id).next_at, null);
    await approved('watch.pause', { id: chosen.id, paused: false }, ['Resume watch']);
    assert.equal((await read()).enabled, true);
    const run = await approved('watch.run_now', { id: chosen.id }, ['Run watch now']);
    assert.equal(run.scheduleId, chosen.id);
    assert.equal(run.trigger, 'manual');
    assert.equal(run.status, 'failed');
    assert.match(run.summary, /Could not read this feed/u);
    assert.deepEqual(run.entries, []);
    assert.equal(row('SELECT status FROM scheduler_runs WHERE id=?', run.id).status, 'failed');
    assert.equal(row('SELECT id FROM scheduler_runs WHERE schedule_id=?', spare.id), undefined);
    await approved('watch.delete', { id: chosen.id }, ['Coverage print feed']);
    assert.equal(await read(), undefined);
    assert.equal(row('SELECT record_id FROM trash_items WHERE record_id=?', chosen.id).record_id, chosen.id);
    assert.deepEqual(scheduleRow(spare.id), unchanged);
  }));

test('Review one plan and authorize only the exact task status selected in its card',
  ['chat.reviewActions'], () => fixture.turn(async (turn) => {
    const { invoke, get } = mcp(turn);
    const a = await invoke('task.create', job('Batch first target'));
    const b = await invoke('task.create', job('Batch optional target'));
    const target = (task) => ({ id: task.id, status: 'follow-up' });
    const actions = [
      { tool: 'task.confirmStatus', target: target(a), label: 'Review Batch first target', recommended: true },
      { tool: 'task.confirmStatus', target: target(b), label: 'Review Batch optional target', recommended: false, reason: 'Optional follow-up.' },
    ];
    const review = invoke('chat.reviewActions', { actions });
    await answerSigningChoice(review, 'Optional follow-up.', { selected: ['action-0'] });
    assert.deepEqual((await review).approved, [0]);
    const changed = await invoke('task.confirmStatus', target(a));
    assert.equal(changed.status, 'follow-up');
    assert.equal((await get('task.get', { id: a.id })).task.status, 'follow-up');
    await assert.rejects(() => invoke('task.confirmStatus', target(b)), /\[DIFM_APPROVAL\]/u);
    assert.equal((await get('task.get', { id: b.id })).task.status, 'new');
    assert.equal(await fixture.page.evaluate(() => window.coverageCards.length), 0);
  }));

test('Ask again when a task changed after its status was selected in a reviewed plan',
  ['chat.reviewActions'], () => fixture.turn(async (turn) => {
    const { invoke, get } = mcp(turn);
    const task = await invoke('task.create', job('Batch changed target'));
    const target = { id: task.id, status: 'follow-up' };
    const review = invoke('chat.reviewActions', { actions: [
      { tool: 'task.confirmStatus', target, label: 'Review Batch changed target', recommended: true },
    ] });
    await answerSigningChoice(review, 'Batch changed target', { selected: ['action-0'] });
    assert.deepEqual((await review).approved, [0]);
    await invoke('task.update', { id: task.id, title: 'Batch changed target, edited' });
    const confirm = invoke('task.confirmStatus', target);
    const declined = assert.rejects(() => confirm, /\[DIFM_APPROVAL\]/u);
    await answerSigningChoice(confirm, 'Batch changed target, edited', { decision: 'cancel' });
    await declined;
    assert.equal((await get('task.get', { id: task.id })).task.status, 'new');
  }));

test('Set the exact saved task and scheduled-job browser access through their approval cards',
  ['work.setBrowserAccess'], () => fixture.turn(async (turn) => {
    const { invoke, get } = mcp(turn);
    const chosen = await invoke('task.create', job('Browser setting target'));
    const spare = await invoke('task.create', job('Browser setting untouched'));
    const set = async (kind, id, requested, selected) => {
      const operation = invoke('work.setBrowserAccess', { kind, id, browserAccess: requested });
      await answerSigningChoice(operation, 'Browser access', { browserAccess: selected });
      assert.deepEqual(await operation, { kind, id, browserAccess: selected });
    };
    await set('task', chosen.id, 'full', 'none');
    assert.equal((await get('task.get', { id: chosen.id })).task.browserAccess, 'none');
    assert.equal((await get('task.get', { id: spare.id })).task.browserAccess ?? 'read-only', 'read-only');
    const schedule = await invoke('schedule.create', { input: {
      name: 'Browser setting schedule', timezone: 'UTC', timing: { kind: 'hourly', minute: 15 }, enabled: false, catchUp: false,
      job: { kind: 'agent', handler: 'run-prompt', input: { engine: 'claude', prompt: 'Read the public status page.', browserAccess: 'read-only' } },
      limits: { timeMs: 30_000, tokens: 2000, costMicros: 0 },
    } });
    assert.equal(schedule.job.input.browserAccess, 'read-only');
    await set('schedule', schedule.id, 'full', 'full');
    assert.equal((await get('schedule.overview')).schedules.find(({ id }) => id === schedule.id).job.input.browserAccess, 'full');
  }));

test('SQL shows one change and separately requests a restore', ['sqlite_write', 'sqlite_restore_snapshot'], () => fixture.turn(async (turn) => {
  const { approved } = mcp(turn);
  const sql = "INSERT INTO file_folder_labels VALUES ('fixture','Travel')";
  const operation = mcp(turn).invoke('sqlite_write', { sql });
  const dialog = fixture.page.locator('[role=alertdialog], [role=dialog], dialog').filter({ hasText: 'Rows affected: 1' }).last();
  await dialog.getByText(sql, { exact: false }).waitFor({ timeout: 10000 });
  await dialog.getByRole('button', { name: 'Apply change' }).click();
  const receipt = await operation;
  assert.equal(row('SELECT label FROM file_folder_labels WHERE folder_id=?', 'fixture').label, 'Travel');
  const { snapshotId } = receipt;
  assert.ok(snapshotId);
  assert.deepEqual(await approved('sqlite_restore_snapshot', { snapshotId }, ['Request database restore']), { pending: true });
}));
