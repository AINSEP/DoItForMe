import assert from 'node:assert/strict';
import { after, before } from 'node:test';
import { DatabaseSync } from 'node:sqlite';
import { join } from 'node:path';
import { createFixture } from './fixture.mjs';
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


const view = (goal) => [goal.state, goal.attemptsUsed, goal.maxAttempts];

test('List goal check kinds, set a task goal, check it without spending a try, and see it met once the task is done',
  ['goal.checkKinds', 'goal.set', 'goal.get', 'goal.list', 'goal.check'], async () => {
    await fixture.turn(async (turn) => {
      const { get, invoke } = mcp(turn);
      const kinds = await get('goal.checkKinds', { search: 'task.get' });
      assert.deepEqual(kinds.kinds.map(({ kind }) => kind), ['task.done', 'task.steps_done', 'task.draft_approved', 'command', 'user-confirms']);
      assert(kinds.readCommands.every(({ id }) => typeof id === 'string'));
      const mine = await invoke('task.create', { title: 'Goal coverage invoice' });
      const other = await invoke('task.create', { title: 'Goal coverage decoy' });
      const set = await invoke('goal.set', { subject: { kind: 'task', taskId: mine.id }, objective: 'Get the invoice done.', checks: [{ kind: 'task.done', taskId: mine.id }], maxAttempts: 2 });
      assert.deepEqual(view(set), ['active', 1, 2]);
      assert.equal(row('SELECT subject_id FROM task_goals WHERE id=?', set.id).subject_id, mine.id);
      await assert.rejects(invoke('goal.set', { subject: { kind: 'task', taskId: mine.id }, objective: 'Again.', checks: [{ kind: 'task.done', taskId: mine.id }] }), /already has a goal/iu);
      const decoy = await invoke('goal.set', { subject: { kind: 'task', taskId: other.id }, objective: 'Decoy goal.', checks: [{ kind: 'task.done', taskId: other.id }] });
      const checked = await invoke('goal.check', { goalId: set.id });
      assert.deepEqual(view(checked), ['active', 1, 2]);
      assert.equal(checked.checks[0].lastResult.passed, false);
      await invoke('task.update', { id: mine.id, status: 'done' });
      const met = await invoke('goal.check', { goalId: set.id });
      assert.equal(met.state, 'met');
      assert.equal((await get('goal.get', { goalId: set.id })).state, 'met');
      assert.equal((await get('goal.get', { subject: { kind: 'task', taskId: other.id } })).id, decoy.id);
      const listed = await get('goal.list', { state: 'active' });
      assert.deepEqual(listed.goals.map(({ id }) => id), [decoy.id]);
      assert.equal(row('SELECT state FROM task_goals WHERE id=?', decoy.id).state, 'active');
    });
  });

test('Cancel a goal, refuse to resume a running or finished goal, and replace a live goal only with its revision',
  ['goal.cancel', 'goal.resume'], async () => {
    await fixture.turn(async (turn) => {
      const { get, invoke } = mcp(turn);
      const mine = await invoke('task.create', { title: 'Goal cancel invoice' });
      const spec = (objective) => ({ subject: { kind: 'task', taskId: mine.id }, objective, checks: [{ kind: 'task.done', taskId: mine.id }] });
      const first = await invoke('goal.set', spec('First goal.'));
      await assert.rejects(invoke('goal.resume', { goalId: first.id, expectedRevision: first.revision }), /still running/iu);
      const second = await invoke('goal.set', { ...spec('Second goal.'), expectedRevision: first.revision });
      assert.equal(row('SELECT state FROM task_goals WHERE id=?', first.id).state, 'cancelled');
      const cancelled = await invoke('goal.cancel', { goalId: second.id });
      assert.deepEqual([cancelled.state, cancelled.stopReason], ['cancelled', 'cancelled']);
      await assert.rejects(invoke('goal.resume', { goalId: second.id, expectedRevision: cancelled.revision }), /finished/iu);
      assert.equal((await get('goal.get', { goalId: second.id })).state, 'cancelled');
    });
  });

test('Mark a user-confirms goal done only after the person approves the card',
  ['goal.markDone'], async () => {
    await fixture.turn(async (turn) => {
      const { invoke, approved } = mcp(turn);
      const mine = await invoke('task.create', { title: 'Goal confirm invoice' });
      const set = await invoke('goal.set', { subject: { kind: 'task', taskId: mine.id }, objective: 'Person confirms.', checks: [{ kind: 'user-confirms', label: 'Looks right' }] });
      assert.equal(row('SELECT state FROM task_goals WHERE id=?', set.id).state, 'active');
      const done = await approved('goal.markDone', { goalId: set.id, checkIndex: 0 }, []);
      assert.equal(done.state, 'met');
      assert.equal(row('SELECT state FROM task_goals WHERE id=?', set.id).state, 'met');
    });
  });
