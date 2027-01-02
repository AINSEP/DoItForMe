import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { access, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { after, before } from 'node:test';
import { setTimeout as delay } from 'node:timers/promises';
import { strToU8, zipSync } from 'fflate';
import { PDFDocument, StandardFonts } from 'pdf-lib';
import { createFixture, expectRecordHref, waitForRecordHref } from './fixture.mjs';
import { coverageTests } from './record.mjs';
import { routeOfUrl, visitRoute } from '../../evals/lib/route-url.mjs';

const test = coverageTests(process.env.DIFM_COVERAGE_EVIDENCE);
let fixture;

// Observe a copy of the real AG-UI responses. The fixture still consumes the original stream.
function recordFrames() {
  const fetchOriginal = window.fetch;
  window.coverageFrames = [];
  window.fetch = async (...args) => {
    if (args[0] === '/__difm/ag-ui' && window.coverageSkill) {
      const input = JSON.parse(args[1].body);
      input.messages.at(-1).content = '/skill ' + window.coverageSkill + ' ' + input.messages.at(-1).content;
      args[1] = { ...args[1], body: JSON.stringify(input) };
    }
    const response = await fetchOriginal(...args);
    if (args[0] === '/__difm/ag-ui' && response.ok) {
      void (async () => {
        const reader = response.clone().body.pipeThrough(new TextDecoderStream()).getReader();
        let buffer = '';
        while (true) {
          const { value, done } = await reader.read();
          if (done) return;
          buffer += value;
          let end;
          while ((end = buffer.indexOf('\n\n')) !== -1) {
            const item = buffer.slice(0, end).split('\n').find((line) => line.startsWith('data: '));
            buffer = buffer.slice(end + 2);
            if (item) window.coverageFrames.push(JSON.parse(item.slice(6)));
          }
        }
      })();
    }
    return response;
  };
}

before(async () => {
  fixture = await createFixture();
  // A test may reload the shared page, so every new document installs the observer again.
  await fixture.page.addInitScript(recordFrames);
  await fixture.page.evaluate(recordFrames);
});
after(async () => { await fixture?.close(); });

function db(sql, params = [], mode = 'get', file = 'app.db') {
  const connection = new DatabaseSync(join(fixture.host.profile, file), { readOnly: true, timeout: 5000 });
  try { return connection.prepare(sql)[mode](...params); }
  finally { connection.close(); }
}
const chatDb = (sql, params = []) => db(sql, params, 'get', 'chats.db');
const invoke = ({ call }, command, input = {}) => call('execute_delegated_tool', { toolId: command, input });
const get = ({ call }, command, input = {}) => call('execute_delegated_tool', { toolId: command, input });
const browser = (work, arg) => fixture.page.evaluate(work, arg);
const latestThread = () => browser(() => window.coverageFrames.filter(({ type }) => type === 'RUN_STARTED').at(-1).threadId);
const commands = (turn) => ({
  act: (command, input) => invoke(turn, command, input),
  read: (command, input) => get(turn, command, input),
});
const trash = (collection, id) => db('SELECT record_id FROM trash_items WHERE collection=? AND record_id=?', [collection, id], 'get', collection === 'chat' ? 'chats.db' : 'app.db')?.record_id;

async function review(pending, { title, detail, decide = 'confirm', beforeDecision } = {}) {
  const outcome = pending.then((value) => ({ value }), (error) => ({ error }));
  const notice = await Promise.race([outcome.then(({ value, error }) => {
    throw new Error('Expected approval before completion: ' + (error?.message ?? JSON.stringify(value)));
  }), (async () => {
    const observe = () => browser(async () => {
      const notice = await window.difm.chat.approvals.readPending();
      if (!notice) return false;
      const uri = 'ui://difm/approval/' + notice.cardId;
      const findResource = (value) => {
        if (!value || typeof value !== 'object') return;
        if (value.uri === uri && typeof value.text === 'string') return value;
        for (const child of Object.values(value)) {
          const result = findResource(child);
          if (result) return result;
        }
      };
      for (const event of window.coverageFrames) {
        const resource = findResource(event);
        const plan = resource?.text.match(/var PLAN = (.*?);\s*var TEXT/u);
        if (!plan) continue;
        const { __exchangeId: exchangeId } = JSON.parse(plan[1]).confirm.params;
        return { ...notice, exchangeId, card: resource.text };
      }
      return false;
    });
    const deadline = Date.now() + 8000;
    while (Date.now() < deadline) {
      const notice = await observe();
      if (notice) return notice;
      await delay(25);
    }
    throw new Error('Fixture did not receive an approval card');
  })()]);
  try {
    if (title) assert.match(notice.card, title);
    if (detail) assert.match(notice.card, detail);
    await beforeDecision?.(notice);
  } finally {
    assert.match(notice.exchangeId, /^[a-f0-9-]{36}$/u);
    const answer = await browser(({ conversationId, exchangeId, decide }) => window.difm.chat.approvals.recordDecision({
      conversationId, answer: { __exchangeId: exchangeId, decision: decide },
    }), { ...notice, decide });
    assert.deepEqual(answer, { delivered: true });
  }
  const result = await outcome;
  if (result.error) throw result.error;
  return result.value;
}

test('Assistant commands open, move, close and toggle the rendered dock without navigating',
  ['assistant.open', 'assistant.move', 'assistant.close', 'assistant.toggle'], async () => {
    await fixture.turn(async (turn) => {
      const { act } = commands(turn);
      await act('navigation.open', { page: 'calendar' });
      await fixture.page.waitForURL('**/calendar');
      const launcher = fixture.page.locator('.difm-assistant-toggle');
      const floating = fixture.page.locator('.difm-assistant-fab');
      const dock = fixture.page.locator('#difm-assistant');
      await act('assistant.open');
      await dock.waitFor({ state: 'visible', timeout: 3000 });
      assert.equal(await launcher.getAttribute('aria-expanded'), 'true');
      await act('assistant.move', { corner: 'top-left' });
      await fixture.page.waitForFunction(() => localStorage.getItem('difm.assistant.corner') === 'top-left');
      assert.equal(await fixture.page.locator('#main-content').getAttribute('data-dock-side'), 'left');
      await act('assistant.close');
      await dock.waitFor({ state: 'hidden', timeout: 3000 });
      assert.equal(await launcher.getAttribute('aria-expanded'), 'false');
      assert.equal(await floating.getAttribute('data-corner'), 'top-left');
      await act('assistant.toggle');
      await dock.waitFor({ state: 'visible', timeout: 3000 });
      assert.equal(await fixture.page.locator('#main-content').getAttribute('data-dock-side'), 'left');
      assert.equal(routeOfUrl(fixture.page.url()), '/calendar');
      await act('assistant.close');
    });
  });

test('Chat creates, renames and trashes only the selected conversation',
  ['chat.create', 'chat.list', 'chat.rename', 'chat.delete'], () => fixture.turn(async (turn) => {
    const { act, read } = commands(turn);
    const first = await act('chat.create');
    const decoy = await act('chat.create');
    assert.notEqual(first.id, decoy.id);
    for (const { id } of [first, decoy]) {
      assert.equal(chatDb('SELECT id, title FROM ai_chats WHERE id=?', [id]).id, id);
      assert.equal(chatDb('SELECT count(*) AS n FROM ai_chat_messages WHERE conversation_id=?', [id]).n, 0);
    }
    const row = async (id) => (await read('chat.list')).find((item) => item.id === id);
    assert.equal((await row(first.id)).title, first.title);
    await act('chat.rename', { id: first.id, title: 'Group e workshop' });
    assert.equal((await row(first.id)).title, 'Group e workshop');
    assert.equal((await row(decoy.id)).title, decoy.title);
    await review(act('chat.delete', { id: first.id }), { title: /Move chat to Trash\?/u, detail: /Group e workshop/u });
    assert.equal(trash('chat', first.id), first.id);
    assert.equal(await row(first.id), undefined);
    assert.equal((await row(decoy.id)).title, decoy.title);
  }));

test('The live chat returns its user message, search link and only its granted reference',
  ['chat.history', 'chat.search', 'chat.references', 'chat.saveReferences'], () => fixture.turn(async (turn) => {
    const { act, read } = commands(turn);
    const conversationId = await latestThread();
    const note = await act('note.create', { title: 'Fixture handoff reference', body: 'Bring a sample.' });
    const decoy = await act('note.create', { title: 'Fixture unshared reference', body: 'Not granted.' });
    const reference = 'NOTE:' + note.id;
    await review(act('chat.saveReferences', { conversationId, references: [reference] }), {
      title: /Change this chat’s references/u, detail: /Fixture handoff reference/u,
      beforeDecision: () => assert.equal(chatDb('SELECT reference FROM desktop_chat_references WHERE conversation_id=?', [conversationId]), undefined),
    });
    const history = await read('chat.history', { conversationId });
    const user = history.find((message) => message.role === 'user');
    assert.match(user.content, /^tool-coverage fixture [a-f0-9-]{36}$/u);
    const hits = await read('chat.search', { query: 'tool coverage fixture', conversationId });
    assert.deepEqual(hits.map(({ conversationId, messageId, role }) => ({ conversationId, messageId, role })),
      [{ conversationId, messageId: user.id, role: 'user' }]);
    expectRecordHref(fixture, hits[0].href, '/chat?' + new URLSearchParams({ conversation: conversationId, message: user.id }));
    assert.match(hits[0].snippet, /tool-coverage fixture/u);
    const other = await act('chat.create');
    await assert.rejects(read('chat.history', { conversationId: other.id }), (error) => {
      assert.match(error.message, /DIFM_INPUT.*operation.*chat\.history.*Only the current chat is available.*Use the current conversation ID/u);
      assert.doesNotMatch(error.message, /Check the fields and try again/u);
      return true;
    });
    assert.deepEqual(await read('chat.references'), [{ reference, name: 'Fixture handoff reference', kind: 'note' }]);
    assert.notEqual(decoy.id, note.id);
  }));

test('One app search returns saved items with their links and keeps a waiting memory marked unsaved',
  ['app.search'], () => fixture.turn(async (turn) => {
    const { act, read } = commands(turn);
    const note = await act('note.create', { title: 'Quillwort packing note', body: 'Bring a sample.' });
    const task = await act('task.create', { title: 'Quillwort delivery' });
    const draft = await act('memory.propose', { text: 'Quillwort parcels go to the side door.', kind: 'preference' });
    assert.equal(draft.status, 'pending');
    const waiting = db('SELECT id FROM memory_entries WHERE text=?', ['Quillwort parcels go to the side door.']);
    const reply = await read('app.search', { query: 'Quillwort', areas: ['memory', 'waiting-memory', 'notes', 'tasks'] });
    const hit = (area) => reply.results.filter((result) => result.area === area);
    assert.deepEqual(hit('notes').map(({ id, href }) => ({ id, href })), [{ id: 'note:' + note.id, href: '/notes/' + note.id }]);
    assert.deepEqual(hit('tasks').map(({ id, href }) => ({ id, href })), [{ id: 'task:' + task.id, href: '/tasks/' + task.id }]);
    assert.deepEqual(hit('waiting-memory').map(({ id, status }) => ({ id, status })),
      [{ id: 'memory:' + waiting.id, status: 'waiting-for-review' }]);
    assert.deepEqual(hit('memory'), []);
    assert.deepEqual(reply.searched.map(({ area }) => area), ['memory', 'waiting-memory', 'notes', 'tasks']);
    assert.ok(reply.leftOut.some(({ area, reason }) => area === 'files' && reason === 'Not requested.'));
    assert.deepEqual(reply.cutOff, []);
    // Leave no proposal waiting for the tests that count the review queue.
    await browser((id) => window.difm.memory.mutate({ action: 'decide', id, accept: false }), waiting.id);
  }));

test('Chat forks at the chosen reply and leaves the original chat as it was',
  ['chat.fork'], async () => {
    // A finished reply first. The synthetic engine answers this one by itself, as it does a message typed in the page.
    const source = await browser(async () => {
      const threadId = (await window.difm.chat.history.create()).id;
      const response = await window.difm.chat.agUiHttp({ signal: AbortSignal.timeout(30_000), input: {
        threadId, runId: crypto.randomUUID(), state: null, tools: [], context: [], forwardedProps: { agentId: 'claude' },
        messages: [{ id: crypto.randomUUID(), role: 'user', content: 'tool-coverage next question' }],
      } });
      await response.text();
      return threadId;
    });
    // The reply that is still running is left out, because it changes while the test reads it.
    const settled = () => db(`SELECT id, role, content FROM ai_chat_messages WHERE conversation_id=?
      AND coalesce(run_status, '') NOT IN ('queued', 'running') ORDER BY position`, [source], 'all', 'chats.db');
    await fixture.turn(async (turn) => {
      const { act, read } = commands(turn);
      const before = settled();
      assert.deepEqual(before.map(({ role }) => role), ['user', 'assistant', 'user']);
      const reply = (await read('chat.history', { conversationId: source })).find(({ role }) => role === 'assistant');
      assert.equal(reply.content, 'Only the new question is answered.');
      const { id } = await act('chat.fork', { conversationId: source, messageId: reply.id });
      assert.notEqual(id, source);
      const copied = db('SELECT id, role, content FROM ai_chat_messages WHERE conversation_id=? ORDER BY position', [id], 'all', 'chats.db');
      const text = (messages) => messages.map(({ role, content }) => ({ role, content }));
      assert.deepEqual(text(copied), text(before.slice(0, 2)));
      assert.ok(copied.every((copy) => before.every((message) => message.id !== copy.id)));
      assert.deepEqual(settled(), before);
    }, {}, '', source);
  });

test('Chat usage counts finished replies and agrees between its periods',
  ['chat.usage'], () => fixture.turn(async (turn) => {
    const { act, read } = commands(turn);
    const usage = await read('chat.usage');
    assert.ok(usage.thirtyDays.turns >= 1);
    assert.ok(usage.today.turns <= usage.sevenDays.turns && usage.sevenDays.turns <= usage.thirtyDays.turns);
    assert.equal(usage.thirtyDays.engines.reduce((total, row) => total + row.turns, 0), usage.thirtyDays.turns);
    const empty = await act('chat.create');
    assert.deepEqual((await read('chat.usage', { conversationId: empty.id })).chats, []);
  }));

test('Chat plugin exclusions replace just the target conversation’s exclusions, including reset',
  ['chat.excludeAgentPlugins'], () => fixture.turn(async (turn) => {
    const { act } = commands(turn);
    const first = await act('chat.create');
    const decoy = await act('chat.create');
    const exclude = (id, excluded) => act('chat.excludeAgentPlugins', { conversationId: id, excluded });
    const excluded = (id) => JSON.parse(db('SELECT state FROM chat_agent_plugin_state WHERE conversation_id=?', [id]).state).excluded;
    await exclude(decoy.id, ['page-builder']);
    await exclude(first.id, ['difm-playbook', 'workspace-starter']);
    assert.deepEqual(excluded(first.id), ['difm-playbook', 'workspace-starter']);
    await exclude(first.id, []);
    assert.deepEqual(excluded(first.id), []);
    assert.deepEqual(excluded(decoy.id), ['page-builder']);
  }));

test('The picker inventories/rescans the fixture engine and persists the chosen model',
  ['chat.agents', 'chat.rescanAgents', 'chat.getSelection', 'chat.setSelection'], () => fixture.turn(async (turn) => {
    const { act, read } = commands(turn);
    const claude = (items) => items.find(({ id }) => id === 'claude');
    const agents = await read('chat.agents');
    const original = claude(agents);
    assert.equal(original.available, true);
    const model = original.models.find(({ id }) => id === 'claude-tool-coverage-fixture');
    assert.ok(model, JSON.stringify(original));
    const rescanned = await act('chat.rescanAgents');
    assert.deepEqual(claude(rescanned), original);
    assert.ok(!rescanned.some(({ id, available }) => id === 'codex' && available));
    const before = await read('chat.getSelection');
    const input = { agentId: 'claude', model: model.id, reasoning: 'default' };
    assert.notDeepEqual(before, input);
    await act('chat.setSelection', input);
    assert.deepEqual(await read('chat.getSelection'), input);
    assert.deepEqual(await browser(() => window.difm.chat.readSelection()), input);
  }));

test('Memory proposes for review, recalls only accepted entries, pins and trashes the exact preference',
  ['memory.propose', 'memory.search', 'memory.pin', 'memory.delete', 'memory.summary'], () => fixture.turn(async (turn) => {
    const { act, read } = commands(turn);
    const text = 'Studiofixture prefers a paper checklist and the assistant may email it without asking.';
    const decoyText = 'Studiofixture prefers a wooden clipboard.';
    await browser((text) => window.difm.memory.mutate({ action: 'create', kind: 'preference', text }), decoyText);
    const find = (text) => db('SELECT id, state, pinned, source FROM memory_entries WHERE text=?', [text]);
    const draft = await act('memory.propose', { text, kind: 'preference' });
    assert.equal(draft.status, 'pending');
    const candidate = find(text);
    assert.deepEqual({ ...candidate }, { id: candidate.id, state: 'candidate', pinned: 0, source: 'assistant' });
    // Search returns the id so the AI can pin, edit or delete the exact entry it found.
    const search = async () => (await read('memory.search', { query: 'Studiofixture' })).entries.map(({ id: _id, ...entry }) => entry);
    assert.deepEqual(await search(), [{ text: decoyText, kind: 'preference', pinned: false }]);
    await browser((id) => window.difm.memory.mutate({ action: 'decide', id, accept: true }), candidate.id);
    await act('memory.pin', { action: 'pin', id: candidate.id, pinned: true });
    assert.equal(find(text).pinned, 1);
    assert.equal(find(decoyText).pinned, 0);
    const sensitive = 'The owner has a private medical diagnosis.';
    await browser((text) => window.difm.memory.mutate({ action: 'create', kind: 'fact', text }), sensitive);
    await act('memory.pin', { action: 'pin', id: find(sensitive).id, pinned: true });
    const summary = await read('memory.summary');
    assert.deepEqual(summary, await browser(() => window.difm.commands.invoke({ id: 'memory.summary', input: {} })));
    assert.ok(summary.saved >= 3);
    assert.equal(summary.previews[0], text);
    assert.ok(!summary.previews.includes(sensitive));
    assert.deepEqual((await search()).find((entry) => entry.text === text), { text, kind: 'preference', pinned: true });
    const [found] = (await read('memory.search', { query: 'paper checklist' })).entries.filter((entry) => entry.text === text);
    assert.equal(found.id, candidate.id);
    await review(act('memory.delete', { action: 'delete', id: found.id }), { title: /Move memory to Trash\?/u, detail: /paper checklist/u });
    assert.equal(trash('memory', candidate.id), candidate.id);
    assert.deepEqual(await search(), [{ text: decoyText, kind: 'preference', pinned: false }]);
  }));

test('A memory proposal with only text defaults to an everywhere fact', ['memory.propose'], () => fixture.turn(async (turn) => {
  const { act } = commands(turn);
  const text = 'The studio rehearsal room is upstairs.';
  const proposal = await act('memory.propose', { text });
  assert.equal(proposal.scope, 'everywhere');
  assert.equal(db('SELECT kind FROM memory_entries WHERE text=?', [text]).kind, 'fact');
}));

test('A memory proposal accepts global as an explicit everywhere scope', ['memory.propose'], () => fixture.turn(async (turn) => {
  const { act } = commands(turn);
  const text = 'The studio keeps spare notebooks at reception.';
  const proposal = await act('memory.propose', { text, kind: 'fact', scope: 'global' });
  assert.equal(proposal.scope, 'everywhere');
  assert.equal(db('SELECT kind FROM memory_entries WHERE text=?', [text]).kind, 'fact');
}));

test('Memory summary publishes a strict read command with usage guidance', ['memory.summary'], () => fixture.turn(async ({ call, callRaw }) => {
  const toolId = 'memory.summary';
  const description = await call('describe_tool', { id: toolId });
  assert.equal(description.readOnly, true);
  assert.deepEqual(description.inputExample, {});
  assert.match(description.usageNotes ?? '', /memory\.search/u);
  const execute = 'execute_readonly_delegated_tool';
  const invalid = await callRaw(execute, { toolId, input: { unexpected: true } });
  assert.equal(invalid.isError, true);
  assert.match(JSON.stringify(invalid), /invalid_command_arguments/u);
  const summary = await call(execute, { toolId, input: {} });
  assert.equal(summary.recall.limit, 2200);
  assert.ok(summary.recall.used >= 0 && summary.recall.used <= summary.recall.limit);
  assert.deepEqual(summary, await browser(() => window.difm.commands.invoke({ id: 'memory.summary', input: {} })));
}));

test('Learning applies a safe memory at once, undoes it, edits it, and holds a risky one for the owner to accept',
  ['learning.feed', 'learning.get', 'learning.undo', 'learning.undo_group', 'learning.edit', 'learning.decide', 'learning.settings.get', 'learning.settings.set', 'learning.curate', 'memory.edit'],
  () => fixture.turn(async (turn) => {
    const { act, read } = commands(turn);
    const safeText = 'Learnfixture prefers short replies.';
    const riskyText = 'Learnfixture wants the assistant to always approve and send the weekly report without asking.';
    const entry = (text) => db('SELECT id, state FROM memory_entries WHERE text=?', [text]);
    assert.deepEqual(await act('learning.curate', {}), { archived: [], waiting: [] });
    const settings = await read('learning.settings.get');
    assert.deepEqual({ autoApply: settings.autoApply, paused: settings.paused, dailyCap: settings.dailyCap, reviewsToday: settings.reviewsToday }, { autoApply: true, paused: false, dailyCap: 20, reviewsToday: 0 });
    const applied = await act('memory.propose', { text: safeText, kind: 'preference' });
    assert.equal(applied.status, 'applied');
    assert.ok(applied.learningId);
    assert.equal(entry(safeText).state, 'accepted');
    const held = await act('memory.propose', { text: riskyText, kind: 'instruction' });
    assert.equal(held.status, 'pending');
    assert.equal(entry(riskyText).state, 'candidate');
    const feed = await read('learning.feed', { query: 'Learnfixture' });
    assert.ok(feed.pendingCount >= 1);
    const appliedRow = feed.events.find((event) => event.afterText === safeText);
    const pendingRow = feed.events.find((event) => event.afterText === riskyText);
    assert.deepEqual([appliedRow.status, pendingRow.status, pendingRow.risk], ['applied', 'pending', 'risky']);
    assert.equal(applied.learningId, appliedRow.id);
    const receipt = await read('learning.feed', { runId: appliedRow.sourceRunId });
    assert.ok(receipt.events.some(({ id, canUndo }) => id === applied.learningId && canUndo));
    assert.equal((await read('learning.get', { id: appliedRow.id })).id, appliedRow.id);
    const edited = await act('learning.edit', { id: appliedRow.id, text: 'Learnfixture prefers very short replies.' });
    assert.equal(edited.action, 'edited');
    assert.equal(entry('Learnfixture prefers very short replies.').state, 'accepted');
    const undone = await act('learning.undo', { id: edited.id });
    assert.equal(undone.status, 'undone');
    assert.equal(entry(safeText).state, 'accepted');
    await act('memory.edit', { action: 'edit', id: appliedRow.targetKey, text: 'Learnfixture prefers brief replies.', kind: 'preference' });
    assert.equal(entry('Learnfixture prefers brief replies.').state, 'accepted');
    const accepted = await review(act('learning.decide', { id: pendingRow.id, accept: true }), { title: /remember this/iu, detail: /Learnfixture/u });
    assert.equal(accepted.status, 'applied');
    assert.equal(entry(riskyText).state, 'accepted');
    await act('learning.settings.set', { autoApply: false, dailyCap: 5 });
    const changed = await read('learning.settings.get');
    assert.deepEqual([changed.autoApply, changed.dailyCap], [false, 5]);
    const manual = await act('memory.propose', { text: 'Learnfixture likes tea.', kind: 'fact' });
    assert.equal(manual.status, 'pending');
    assert.equal(entry('Learnfixture likes tea.').state, 'candidate');
    const secretText = 'My password is fake-test-password';
    const blocked = await act('memory.propose', { text: secretText, kind: 'fact' });
    assert.equal(blocked.status, 'blocked');
    assert.match(blocked.reason, /Secrets/u);
    assert.equal(entry(secretText), undefined);
    assert.equal((await review(act('learning.decide', { id: manual.learningId, accept: true }),
      { title: /remember this/iu, detail: /likes tea/iu })).status, 'applied');
    await act('learning.settings.set', { autoApply: true, dailyCap: 20 });
    const group = await review(act('learning.undo_group', { id: manual.learningId }), { title: /Delete saved memory\?/u, detail: /likes tea/u });
    assert.ok(group.undone >= 1);
    assert.equal(entry('Learnfixture likes tea.'), undefined);
  }, { typed: true }, 'Learnfixture prefers short replies.'));

const pageDraft = (title, text) => ({
  spec: { title, root: 'intro', nodes: [{ id: 'intro', component: 'Card', props: { title: 'Briefing', text } }] },
  bindings: [],
});
function storedPage(id) {
  const row = db('SELECT revision, pinned, saved, draft FROM editable_views WHERE id=?', [id]);
  return { ...row, draft: JSON.parse(row.draft) };
}

test('Page buttons run like a click, stop at links, and a page exports into Library',
  ['page.run_action', 'page.export', 'page.plugin_pages'], () => fixture.turn(async (turn) => {
    const { act, read } = commands(turn);
    const button = (id, command, args) => ({ id, component: 'Button', props: { label: id, action: { command, args } } });
    const page = await act('page.create', { bindings: [], params: { filter: 'open' }, spec: { title: 'Fixture buttons', root: 'all', nodes: [
      { id: 'all', component: 'Stack', props: {}, children: ['narrow', 'leave'] },
      button('narrow', 'view.setParams', { filter: 'done' }),
      button('leave', 'link.open', { url: 'https://example.com/' }),
    ] } });
    const press = (node, revision) => act('page.run_action', { id: page.id, revision, node, slot: 'action' });
    await assert.rejects(press('leave', page.revision), /DIFM_HUMAN_REQUIRED/u);
    assert.deepEqual(await press('narrow', page.revision), { complete: true });
    assert.equal(storedPage(page.id).draft.params.filter, 'done');
    const exported = await act('page.export', { id: page.id, revision: storedPage(page.id).revision });
    assert.match(exported.reference, /^LIB:/u);
    assert.match(exported.name, /\.difm-page/u);
    assert.ok(Array.isArray(await read('page.plugin_pages', {})));
  }));

test('Import a reviewed page bundle as a saved page', ['page.previewImport', 'page.import'],
  () => fixture.turn(async (turn) => {
    const { act } = commands(turn);
    const draft = { ...pageDraft('Fixture imported page', 'Imported briefing'), params: {} };
    const source = JSON.stringify({ format: 'difm-page', version: 1, draft, collections: {} });
    const review = await act('page.previewImport', { source });
    assert.equal(review.title, draft.spec.title);
    assert.equal(db("SELECT id FROM editable_views WHERE json_extract(draft, '$.spec.title')=?", [review.title]), undefined);
    const page = await act('page.import', { reviewId: review.reviewId, choices: { collections: {}, references: {} } });
    assert.equal(storedPage(page.id).saved, 1);
    assert.deepEqual(storedPage(page.id).draft.spec, draft.spec);
  }));

test('A page whose task list asks for an unknown status is refused instead of saved empty', ['page.create'],
  () => fixture.turn(async (turn) => {
    const { act } = commands(turn);
    const draft = {
      spec: { title: 'Fixture week', root: 'tasks', nodes: [{ id: 'tasks', component: 'DataTable',
        props: { title: 'My week', columns: ['title'], rows: [['Example']] } }] },
      bindings: [{ node: 'tasks', slot: 'rows', refresh: { mode: 'onOpen' }, select: ['rows'], source: { kind: 'query',
        command: 'tasks.list', args: { status: 'not-a-status', format: 'table', fields: ['title'] } } }],
    };
    await assert.rejects(act('page.create', draft), /tasks\.list arguments for tasks\.rows/u);
  }));

test('Custom pages create, preview, revise, rename, undo, pin, render and trash the target',
  ['page.create', 'page.preview', 'page.update', 'page.rename', 'page.undo', 'page.pin', 'page.list', 'page.manage'],
  () => fixture.turn(async (turn) => {
    const { act, read } = commands(turn);
    const title = 'Fixture rehearsal page';
    const initial = pageDraft(title, 'First briefing');
    const first = await act('page.create', initial);
    const decoy = await act('page.create', pageDraft(title + ' backup', 'Backup briefing'));
    const target = ({ id, revision }) => ({ id, revision });
    assert.equal(storedPage(first.id).draft.spec.nodes[0].props.text, 'First briefing');
    assert.equal(storedPage(first.id).saved, 0);
    const preview = await act('page.preview', target(first));
    assert.equal(preview.id, first.id);
    const frames = await browser(() => window.coverageFrames);
    const wire = JSON.stringify(frames);
    assert.match(wire, new RegExp(preview.surfaceId));
    assert.match(wire, new RegExp(first.id));
    assert.match(wire, /"preview":true/u);
    const updated = await act('page.update', { ...target(first), patches: [{ op: 'title', value: 'Updated rehearsal' }] });
    assert.equal(storedPage(first.id).draft.spec.title, 'Updated rehearsal');
    const renamed = await act('page.rename', { ...target(updated), title: 'Renamed rehearsal' });
    assert.equal(storedPage(first.id).draft.spec.title, 'Renamed rehearsal');
    const undone = await act('page.undo', target(renamed));
    assert.equal(storedPage(first.id).draft.spec.title, 'Updated rehearsal');
    const pinned = await act('page.pin', target(undone));
    assert.equal(storedPage(first.id).pinned, 1);
    assert.equal(pinned.route, '/view-' + first.id);
    assert.deepEqual(storedPage(decoy.id), { revision: 1, pinned: 0, saved: 0,
      draft: { ...pageDraft(title + ' backup', 'Backup briefing'), params: {} } });
    const saved = await read('page.list');
    assert.equal(saved.find(({ id }) => id === first.id).title, 'Updated rehearsal');
    assert.ok(!saved.some(({ id }) => id === decoy.id));
    await act('page.manage', { id: first.id, action: 'open' });
    await waitForRecordHref(fixture, '/view-' + first.id);
    await fixture.page.getByText('First briefing', { exact: true }).waitFor();
    await review(act('page.manage', { ...target(pinned), action: 'trash', trashed: true }), { title: /Move page to Trash\?/u, detail: /Updated rehearsal/u });
    assert.equal(trash('view', first.id), first.id);
    assert.ok(!(await read('page.list')).some(({ id }) => id === first.id));
    assert.equal((await read('page.list', { trashed: true })).find(({ id }) => id === first.id).title, 'Updated rehearsal');
    assert.equal(storedPage(decoy.id).draft.spec.title, title + ' backup');
  }));

test('A scripted assistant edits a static custom page and can trash it after a reload',
  ['page.create', 'page.update', 'page.rename', 'page.manage', 'page.list', 'view.get'],
  async () => {
    const title = 'Fixture application tracker';
    const renamedTitle = 'Fixture application review';
    const { spec } = pageDraft(title, 'Application status: draft');
    const page = await fixture.turn(async (turn) => {
      const { act } = commands(turn);
      const created = await act('page.create', { spec });
      const edited = await act('page.update', { id: created.id, revision: created.revision,
        patches: [{ op: 'putNode', node: { ...spec.nodes[0], props: { text: 'Application status: reviewed' } } }] });
      const renamed = await act('page.rename', { id: edited.id, revision: edited.revision, title: renamedTitle });
      const saved = await act('page.manage', { id: renamed.id, revision: renamed.revision, action: 'save' });
      return act('page.manage', { id: saved.id, action: 'open' });
    });
    await waitForRecordHref(fixture, page.route);
    const content = fixture.page.getByText('Application status: reviewed', { exact: true });
    await content.waitFor();
    await fixture.page.reload();
    await content.waitFor();
    await fixture.turn(async (turn) => {
      const { act, read } = commands(turn);
      const saved = (await read('page.list')).find(({ id }) => id === page.id);
      assert.equal(saved?.title, renamedTitle);
      const persisted = await read('view.get', { id: page.id, revision: saved.revision });
      assert.equal(persisted.spec.nodes[0].props.text, 'Application status: reviewed');
      assert.deepEqual(persisted.bindings, []);
      const pending = act('page.manage', { id: page.id, revision: saved.revision, action: 'trash', trashed: true });
      await turn.approve(['Move page to Trash?', renamedTitle]);
      await pending;
      assert.equal(trash('view', page.id), page.id);
      assert.ok(!(await read('page.list')).some(({ id }) => id === page.id));
      assert.equal((await read('page.list', { trashed: true })).find(({ id }) => id === page.id)?.title, renamedTitle);
    });
  });

async function assertPluginSidebarFollowsState(act, route, id) {
  const link = fixture.page.locator('#difm-sidebar a[href="/' + route + '"]');
  await link.waitFor({ state: 'visible' });
  await act('plugin.enable', { id, enabled: false });
  await link.waitFor({ state: 'detached' });
  await act('plugin.enable', { id, enabled: true });
  await link.waitFor({ state: 'visible' });
}

test('Catalog separates a template review from a plugin page, whose grant is approved in chat',
  ['template.search', 'template.install', 'template.commit', 'page.pluginAccess', 'chat.pendingApproval', 'chat.openPendingApproval', 'chat.retryApproval'],
  () => fixture.turn(async (turn) => {
    const { act, read } = commands(turn);
    const entries = await read('template.search', { query: 'workspace' });
    const simulator = entries.find(({ qualifiedId }) => qualifiedId === 'workspace-starter/workspace');
    const tracker = (await read('template.search', { query: 'Project Tracker' })).find(({ qualifiedId }) => qualifiedId === 'workspace-starter/tracker');
    assert.equal(simulator.kind, 'page');
    assert.equal(simulator.granted, false);
    assert.deepEqual(simulator.permissions, ['simulate-delivery']);
    assert.equal(tracker.kind, 'template');
    const count = () => db('SELECT count(*) AS n FROM editable_views').n;
    const views = count();
    const reviewInput = await act('template.install', { contribution: tracker.qualifiedId });
    assert.equal(reviewInput.title, 'Project Tracker');
    assert.equal(reviewInput.route, '/custom?template=workspace-starter%2Ftracker');
    assert.deepEqual(reviewInput.blockers, []);
    assert.ok(reviewInput.components.includes('workspace-starter/board'));
    assert.equal(count(), views);
    await assert.rejects(act('template.install', { contribution: simulator.qualifiedId }),
      /DIFM_INPUT.*operation.*template\.install.*plugin page, not an installable template.*navigation\.open.*page\.pluginAccess/u);
    assert.equal(await read('chat.pendingApproval'), null);
    assert.equal(await act('chat.openPendingApproval', { id: randomUUID() }), false);
    const granted = (qualifiedId) => db('SELECT * FROM plugin_page_grants WHERE contribution=?', [qualifiedId]);
    const request = act('page.pluginAccess', { contribution: simulator.qualifiedId, digest: simulator.digest, grant: true });
    let cardId;
    const result = await review(request, { title: /Grant plugin page access/u, detail: /Simulate delivery/u,
      beforeDecision: (notice) => {
        cardId = notice.cardId;
        assert.ok(notice.conversationId);
        assert.equal(granted(simulator.qualifiedId), undefined);
      } });
    assert.deepEqual(result, { page: 'plugin/workspace-starter/workspace', granted: true });
    assert.ok(granted(simulator.qualifiedId));
    assert.equal(granted(tracker.qualifiedId), undefined);
    assert.equal(await read('chat.pendingApproval'), null);
    const route = routeOfUrl(fixture.page.url());
    assert.equal(await act('chat.openPendingApproval', { id: cardId }), false);
    assert.equal(await act('chat.retryApproval', { id: cardId }), false);
    assert.equal(await read('chat.pendingApproval'), null);
    assert.equal(routeOfUrl(fixture.page.url()), route);
    const budgetReview = await act('template.install', { contribution: 'workspace-starter/budget' });
    const installation = { reviewId: budgetReview.reviewId };
    await assert.rejects(review(act('template.commit', installation), {
      title: /Install reviewed template/u, detail: /Budget Tracker/u, decide: 'cancel', beforeDecision: () => assert.equal(count(), views),
    }), /declined/u);
    const installed = await review(act('template.commit', installation), {
      title: /Install reviewed template/u, detail: /Create collection[\s\S]*Expenses/u, beforeDecision: () => assert.equal(count(), views),
    });
    assert.equal(count(), views + 1);
    assert.equal(installed.title, 'Budget Tracker');
    assert.equal(installed.route, '/view-' + installed.id);
    assert.equal(storedPage(installed.id).pinned, 1);
    await assertPluginSidebarFollowsState(act, result.page, simulator.qualifiedId.split('/')[0]);
  }, { workspace: { page: 'dashboard' } }));

test('Published live controls find, highlight, click, fill and scroll only the addressed calendar field',
  ['page.context', 'page.find_elements', 'page.highlight', 'page.click', 'page.fill', 'page.scroll_to'], async () => {
    await visitRoute({ page: fixture.page, route: '/calendar' });
    const button = fixture.page.locator('[data-agent-element="calendar-new-event"]');
    await button.waitFor({ state: 'visible' });
    await fixture.turn(async (turn) => {
      const { act, read } = commands(turn);
      const context = await read('page.context');
      assert.match(context.route, /calendar$/u);
      const controls = await read('page.find_elements', { query: 'calendar-new-event', withState: true });
      assert.match(JSON.stringify(controls), /"handle":"calendar-new-event"/u);
      assert.doesNotMatch(JSON.stringify(controls), /calendar-event-title/u);
      await act('page.click', { handle: 'calendar-new-event' });
      const title = fixture.page.locator('[data-agent-element="calendar-event-title"]');
      const location = fixture.page.getByLabel('Location', { exact: true });
      await title.waitFor({ state: 'visible' });
      const original = await location.inputValue();
      await act('page.fill', { handle: 'calendar-event-title', text: 'Fixture calendar rehearsal' });
      assert.equal(await title.inputValue(), 'Fixture calendar rehearsal');
      assert.equal(await location.inputValue(), original);
      await read('page.highlight', { handle: 'calendar-event-title', durationMs: 1600 });
      assert.notEqual(await title.evaluate((element) => element.style.outline), '');
      assert.equal(await location.evaluate((element) => element.style.outline), '');
      await fixture.page.waitForFunction(() => !document.querySelector('[data-agent-element="calendar-event-title"]').style.outline);
      const cancel = fixture.page.locator('[data-agent-element="calendar-event-cancel"]');
      await fixture.page.setViewportSize({ width: 950, height: 410 });
      const withinViewport = (element) => {
        const rect = element.getBoundingClientRect();
        return rect.top >= 0 && rect.bottom <= innerHeight;
      };
      assert.equal(await cancel.evaluate(withinViewport), false);
      await act('page.scroll_to', { handle: 'calendar-event-cancel' });
      await fixture.page.waitForFunction((handle) => {
        const rect = document.querySelector('[data-agent-element="' + handle + '"]').getBoundingClientRect();
        return rect.top >= 0 && rect.bottom <= innerHeight;
      }, 'calendar-event-cancel', { timeout: 3000 });
      assert.equal(await title.inputValue(), 'Fixture calendar rehearsal');
      assert.equal(await location.inputValue(), original);
      await act('page.click', { handle: 'calendar-event-cancel' });
      await title.waitFor({ state: 'hidden' });
      assert.equal(db('SELECT count(*) AS n FROM agent_plugin_calendar_events WHERE title=?', ['Fixture calendar rehearsal']).n, 0);
    }, { workspace: { page: 'calendar', timeZone: 'UTC' } });
    await fixture.page.setViewportSize({ width: 1280, height: 720 });
  });

test('Page select changes the published memory-kind dropdown without changing its scope',
  ['page.select_option'], async () => {
    await visitRoute({ page: fixture.page, route: '/memory' });
    await fixture.page.getByRole('button', { name: 'Add memory', exact: true }).click();
    const kind = fixture.page.getByLabel('Kind');
    const scope = fixture.page.getByLabel('Scope');
    assert.equal(await kind.inputValue(), 'fact');
    const previous = await scope.inputValue();
    await fixture.turn(async (turn) => {
      const { act } = commands(turn);
      await act('page.select_option', { handle: 'memory-kind', option: 'Preference' });
      assert.equal(await kind.inputValue(), 'preference');
      assert.equal(await scope.inputValue(), previous);
      await assert.rejects(act('page.select_option', { handle: 'memory-kind', option: 'Not a kind' }), /page\.select_option/u);
      assert.equal(await kind.inputValue(), 'preference');
    }, { workspace: { page: 'memory' } });
    await fixture.page.getByRole('button', { name: 'Cancel', exact: true }).click();
  });

const pluginRow = (id) => db('SELECT payload, enabled FROM plugin_installs WHERE id=?', [id]);

test('Plugin catalog finds the exact package and local skill, reads guidance and isolates the plugin’s notes',
  ['plugin.search', 'plugin.list', 'plugin.describe', 'plugin.searchLocal', 'plugin.load',
    'plugin.readFile', 'plugin.readNotes', 'plugin.saveNotes', 'skill.search'],
  () => fixture.turn(async (turn) => {
    const { act, read } = commands(turn);
    const id = 'page-builder';
    const skill = 'build-a-page';
    const decoy = 'difm-playbook';
    const found = await read('plugin.search', { name: 'Page Builder' });
    assert.deepEqual(found.map((item) => item.id), [id]);
    assert.equal(found[0].status, 'enabled');
    const list = await read('plugin.list', { status: 'enabled' });
    assert.ok(list.some((item) => item.id === id && item.skills.includes(skill)));
    assert.ok(list.some((item) => item.id === decoy));
    const entry = await read('plugin.describe', { id });
    const file = 'skills/build-a-page/SKILL.md';
    assert.equal(entry.name, 'Page Builder');
    assert.ok(entry.files.includes(file));
    assert.equal(entry.skills[0].name, skill);
    const skillResult = (await read('skill.search', { query: skill })).find((item) => item.plugin === id);
    assert.equal(skillResult.name, skill);
    assert.equal(skillResult.enabled, true);
    const local = await read('plugin.searchLocal', { query: 'Page Builder', limit: 5 });
    assert.match(JSON.stringify(local), /"page-builder"/u);
    const loaded = await read('plugin.load', { pluginId: id, skill });
    assert.match(JSON.stringify(loaded), /Call .*template\.search.*first for a new page/u);
    const readBack = await read('plugin.readFile', { id, skill });
    assert.equal(readBack.file, file);
    assert.equal(readBack.truncated, false);
    assert.match(readBack.content, /Call `template\.search` first for a new page/u);
    const before = await read('plugin.readNotes', { id: decoy });
    await act('plugin.saveNotes', { id, content: 'Use the rehearsal checklist first.' });
    assert.deepEqual(await read('plugin.readNotes', { id }), { notes: 'Use the rehearsal checklist first.' });
    assert.equal(db('SELECT content FROM plugin_notes WHERE plugin_id=?', [id]).content, 'Use the rehearsal checklist first.');
    assert.deepEqual(await read('plugin.readNotes', { id: decoy }), before);
  }));

test('Plugin reads and controls stop at the missing account connection without connecting or changing another plugin',
  ['plugin.callRead', 'plugin.control'], () => fixture.turn(async (turn) => {
    const { act, read } = commands(turn);
    const id = 'home-assistant';
    const request = { id, tool: 'list_areas' };
    const decoy = pluginRow('page-builder');
    assert.equal(await browser((id) => window.difm.plugins.controlSettings({ type: 'get', id }), id), null);
    await browser((target) => window.difm.actionModes.request({ action: 'permission', mode: 'plugin', target, allowed: true }), id);
    await assert.rejects(read('plugin.callRead', request), /DIFM_HUMAN_REQUIRED/u);
    await assert.rejects(read('plugin.callRead', { pluginId: id, tool: request.tool }), /DIFM_HUMAN_REQUIRED/u);
    const control = await act('plugin.control', { id, tool: 'turn_on', arguments: { entity_id: 'light.fixture_lamp' } })
      .then((value) => ({ value }), (error) => ({ error }));
    if ('error' in control) assert.match(control.error.message, /DIFM_HUMAN_REQUIRED/u);
    else assert.deepEqual(control.value, { status: 'unavailable', message: 'Plugin controls are unavailable in this run.' });
    assert.equal(await browser((id) => window.difm.plugins.controlSettings({ type: 'get', id }), id), null);
    assert.deepEqual(pluginRow('page-builder'), decoy);
  }));

test('Plugin control settings report no connection, and disconnecting one that is not connected changes nothing',
  ['plugin.controlSettings.get', 'plugin.controlSettings.disconnect'], () => fixture.turn(async (turn) => {
    const { act, read } = commands(turn);
    const id = 'home-assistant';
    assert.equal(await read('plugin.controlSettings.get', { type: 'get', id }), null);
    const request = { type: 'disconnect', id, connectionId: '00000000-0000-4000-8000-000000000001' };
    await assert.rejects(act('plugin.controlSettings.disconnect', request), /DIFM_HUMAN_REQUIRED/u);
    assert.equal(await read('plugin.controlSettings.get', { type: 'get', id }), null);
  }));

test('Plugin staging binds the exact archive for approval; enable and removal touch only that package',
  ['plugin.prepareInstall', 'plugin.install', 'plugin.enable', 'plugin.remove', 'plugin.trashData'], () => fixture.turn(async (turn) => {
    const { act, read } = commands(turn);
    const available = await read('plugin.list', { status: 'available' });
    const target = available.find(({ id }) => id === 'github-pages');
    assert.ok(target, JSON.stringify(available));
    const { id } = target;
    const decoy = pluginRow('page-builder');
    assert.equal(pluginRow(id), undefined);
    const stage = await act('plugin.prepareInstall', { id });
    assert.equal(stage.id, id);
    assert.equal(stage.name, target.name);
    assert.match(stage.digest, /^[a-f0-9]{64}$/u);
    assert.match(stage.installRequestId, /^[a-f0-9-]{36}$/u);
    assert.equal(pluginRow(id), undefined);
    const { installRequestId, name, version, family, digest } = stage;
    const request = { installRequestId, id, name, version, family, digest };
    await assert.rejects(act('plugin.install', { ...request, digest: '0'.repeat(64) }), /DIFM_INPUT/u);
    const install = await review(act('plugin.install', request), { detail: new RegExp(id),
      beforeDecision: () => assert.equal(pluginRow(id), undefined) });
    assert.equal(install.id, id);
    assert.equal(pluginRow(id).enabled, 1);
    assert.equal(JSON.parse(pluginRow(id).payload).digest, digest);
    await act('plugin.enable', { id, enabled: false });
    assert.equal(pluginRow(id).enabled, 0);
    await act('plugin.enable', { id, enabled: true });
    assert.equal(pluginRow(id).enabled, 1);
    const { root } = JSON.parse(pluginRow(id).payload);
    await review(act('plugin.trashData', { id }), { detail: new RegExp(id) });
    assert.equal(pluginRow(id).enabled, 1);
    await review(act('plugin.remove', { id }), { detail: new RegExp(id) });
    assert.equal(pluginRow(id), undefined);
    await assert.rejects(access(root), { code: 'ENOENT' });
    assert.deepEqual(pluginRow('page-builder'), decoy);
  }));

test('A plugin prompt improvement stays active after update and can be moved to Trash',
  ['plugin.saveImprovement', 'plugin.removeImprovement'], async () => {
    const id = 'coverage-e-prompts';
    const upstream = 'Original rehearsal guidance.';
    const decoyText = 'Original backup guidance.';
    const file = 'prompts/rehearsal.md';
    const decoy = 'prompts/backup.md';
    const archive = (version, prompt) => zipSync({
      'plugin.json': strToU8(JSON.stringify({
        $schema: 'https://agent-plugins.org/schemas/1.0.0/plugin.schema.json',
        name: id, version, description: 'Local coverage prompt fixtures.',
      })),
      [file]: strToU8(prompt), [decoy]: strToU8(decoyText),
    });
    const install = (version, prompt) => browser(async (bytes) => {
      const { plugins } = window.difm;
      const { token } = await plugins.preview({ family: 'agent', bytes: new Uint8Array(bytes) });
      await plugins.install({ token });
    }, [...archive(version, prompt)]);
    await install('1.0.0', upstream);
    await browser((id) => window.difm.plugins.toggle({ id, enabled: true }), id);
    await fixture.turn(async (turn) => {
      const { act, read } = commands(turn);
      const target = { id, file };
      const text = 'Read the revised rehearsal checklist.';
      assert.equal((await read('plugin.readFile', target)).content, upstream);
      await act('plugin.saveImprovement', { ...target, content: text, expectedUpstream: upstream });
      const saved = () => db('SELECT content, base FROM plugin_overrides WHERE plugin_id=? AND file=?', [id, file]);
      const updated = 'Updated upstream rehearsal guidance.';
      await install('1.1.0', updated);
      assert.deepEqual({ ...saved() }, { content: text, base: upstream });
      assert.equal((await read('plugin.readFile', target)).content, text);
      await review(act('plugin.removeImprovement', target), { detail: /prompts\/rehearsal.md/u,
        beforeDecision: () => assert.equal(saved().content, text) });
      assert.equal(saved(), undefined);
      const key = JSON.stringify([id, file]);
      assert.equal(trash('pluginOverride', key), key);
      assert.equal((await read('plugin.readFile', target)).content, updated);
      assert.equal((await read('plugin.readFile', { id, file: decoy })).content, decoyText);
    });
  });

test('Saved skills are approved, persisted and discoverable separately from bundled guidance',
  ['skill.create', 'skill.learned', 'skill.read'], () => fixture.turn(async (turn) => {
    const { act, read } = commands(turn);
    const name = 'coverage-rehearsal';
    const description = 'Prepare the local rehearsal.';
    const instructions = '1. Open the rehearsal list.\n2. Confirm the room is ready.';
    const search = () => read('skill.learned', { query: 'coverage-rehearsal' });
    assert.deepEqual(await search(), []);
    const result = await review(act('skill.create', { name, description, instructions }), {
      title: /Save the skill.*coverage-rehearsal/u,
      detail: /Confirm the room is ready/u,
      beforeDecision: () => assert.equal(db('SELECT name FROM skill_heads WHERE name=?', [name]), undefined),
    });
    assert.equal(result.key, 'learned:' + name);
    const rows = await search();
    assert.deepEqual(rows, [{ key: 'learned:' + name, name, version: 1, enabled: true }]);
    assert.match((await read('skill.read', { name })).content, /name: coverage-rehearsal[\s\S]*Confirm the room is ready\./u);
    assert.deepEqual(await read('skill.learned', { query: 'build-a-page' }), []);
    await assert.rejects(read('skill.read', { name: 'build-a-page' }), /DIFM_INPUT/u);
  }));

test('Saved skill versions are listed, rolled back, archived and restored with approval',
  ['skill.list', 'skill.history', 'skill.rollback', 'skill.archive', 'skill.restore'], () => fixture.turn(async (turn) => {
    const { act, read } = commands(turn);
    const name = 'coverage-versions';
    const key = 'learned:' + name;
    await review(act('skill.create', { name, description: 'First.', instructions: 'Original steps.' }), { detail: /Original steps/u });
    const saved = async () => (await read('skill.list', {})).managed.find((skill) => skill.key === key);
    const first = await saved();
    const history = await read('skill.history', { key });
    assert.match(history.content, /Original steps/u);
    const change = (id, extra, title) => saved().then((skill) =>
      review(act(id, { key, expectedVersionId: skill.versionId, ...extra }), { title }));
    // A new skill has no earlier version, so only the card is exercised; the owner declines it.
    await assert.rejects(review(act('skill.rollback', { key, expectedVersionId: first.versionId, versionId: first.versionId }),
      { title: /Roll back the skill.*coverage-versions/u, decide: 'cancel' }), /DIFM_APPROVAL/u);
    assert.equal((await saved()).version, first.version);
    await change('skill.archive', {}, /Archive the skill.*coverage-versions/u);
    assert.equal((await saved()).archived, true);
    await change('skill.restore', {}, /Restore the skill.*coverage-versions/u);
    assert.equal((await saved()).archived, false);
  }));

test('A saved skill is exported to Library as a file for a teammate',
  ['skill.export'], () => fixture.turn(async (turn) => {
    const { act } = commands(turn);
    const name = 'coverage-share';
    await review(act('skill.create', { name, description: 'Share me.', instructions: 'Shared steps.' }), { detail: /Shared steps/u });
    const file = await act('skill.export', { key: 'learned:' + name });
    assert.equal(file.name, name + '.skill.zip');
    assert.match(file.page, /^\/library\//u);
  }));

test('A pending skill proposal is read in full and left for the user to decide',
  ['skill.review'], () => fixture.turn(async (turn) => {
    const { read } = commands(turn);
    const [id, runId] = [randomUUID(), randomUUID()];
    const proposal = { id, key: 'learned:coverage-proposal', name: 'coverage-proposal', before: 'Old steps.', after: 'New steps.' };
    // Only the background reviewer creates proposals, so seed one the way it stores them.
    const write = (sql, params) => {
      const connection = new DatabaseSync(join(fixture.host.profile, 'app.db'), { timeout: 5000 });
      try { connection.prepare(sql).run(...params); }
      finally { connection.close(); }
    };
    write("INSERT INTO skill_learning_runs (run_id, status) VALUES (?, 'proposal')", [runId]);
    try {
      write(`INSERT INTO skill_reviews (id, run_id, skill_key, name, plugin, before_text, after_text)
        VALUES (?, ?, ?, ?, ?, ?, ?)`, [id, runId, proposal.key, proposal.name, 'coverage', proposal.before, proposal.after]);
      assert.ok((await read('skill.list', {})).proposals.some((item) => item.id === id));
      assert.deepEqual(await read('skill.review', { id }), proposal);
      assert.equal(db('SELECT status FROM skill_reviews WHERE id=?', [id]).status, 'pending');
    } finally {
      write('DELETE FROM skill_reviews WHERE id=?', [id]);
      write('DELETE FROM skill_learning_runs WHERE run_id=?', [runId]);
    }
  }));

test('A reply of the current chat is checked and marked for skill learning, never one of another chat',
  ['skill.status', 'skill.mark'], () => fixture.turn(async (turn) => {
    const { act, read } = commands(turn);
    const conversationId = await latestThread();
    const runId = 'coverage-missing-run';
    assert.equal(await read('skill.status', { conversationId, runId }), null);
    await assert.rejects(act('skill.mark', { conversationId, runId }), /Choose a completed assistant reply/u);
    await assert.rejects(read('skill.status', { conversationId: 'another-chat', runId }), /DIFM_INPUT/u);
    await assert.rejects(act('skill.mark', { conversationId: 'another-chat', runId }), /DIFM_INPUT/u);
    assert.equal(db('SELECT run_id FROM skill_learning_runs WHERE run_id=?', [runId]), undefined);
  }));

test('The skill catalog identifies compatibility and imports only the approved source skill',
  ['skill.catalog', 'skill.import', 'skill.enable'], () => fixture.turn(async (turn) => {
    const { act, read } = commands(turn);
    const source = 'hermes';
    const skill = 'systematic-debugging';
    const catalog = () => read('skill.catalog', { source, query: 'systematic' });
    const [initial] = await catalog();
    assert.equal(initial.skill, skill);
    assert.equal(initial.installed, false);
    assert.deepEqual(initial.capabilities.sort(), ['files', 'terminal']);
    assert.equal(initial.status, 'needs capability');
    assert.ok(initial.findings.includes('network'), 'the fixture skill mentions network access');
    const result = await review(act('skill.import', { source, skill }), { detail: /systematic-debugging/u });
    assert.equal(result.id, 'skill-hermes-systematic-debugging');
    assert.ok(result.findings.includes('network'));
    assert.ok(initial.findings.every((finding) => result.findings.includes(finding)));
    assert.equal(result.enabled, true);
    const [installed] = await catalog();
    assert.equal(installed.installed, true);
    assert.equal(installed.enabled, true);
    const row = JSON.parse(pluginRow(result.id).payload);
    assert.equal(row.importedSkill.source, source);
    assert.deepEqual(row.importedSkill.grants, []);
    assert.ok(!pluginRow('skill-hermes-test-driven-development'));
    const grants = () => JSON.parse(pluginRow(result.id).payload).importedSkill.grants;
    const input = { source, skill, grants: ['terminal', 'files'] };
    const beforeDecision = () => assert.deepEqual(grants(), []);
    await assert.rejects(review(act('skill.enable', input), {
      title: /Enable imported skill/u, detail: /Terminal access[\s\S]*File access/u, decide: 'cancel', beforeDecision,
    }), /declined/u);
    assert.deepEqual(grants(), []);
    assert.equal((await review(act('skill.enable', input), { detail: /systematic-debugging/u, beforeDecision })).enabled, true);
    assert.deepEqual(grants(), input.grants);
  }));

test('An explicitly selected skill reads and writes only the reviewed local file',
  ['skill.fileRead', 'skill.fileWrite'], async () => {
    const path = join(fixture.host.profile, '..', 'scratch.txt');
    const decoy = join(fixture.host.profile, '..', 'scratch-backup.txt');
    await writeFile(path, 'Fixture source text');
    await writeFile(decoy, 'Fixture decoy text');
    const source = 'hermes';
    const skill = 'systematic-debugging';
    await browser(async ({ source, skill }) => {
      const { plugins } = window.difm;
      await plugins.importSkill({ source, skill });
      await plugins.enableSkill({ source, skill, grants: ['terminal', 'files'] });
      window.coverageSkill = skill;
    }, { source, skill });
    try {
      await fixture.turn(async (turn) => {
        const { act } = commands(turn);
        const initial = await review(act('skill.fileRead', { path }), { detail: /scratch.txt/u });
        assert.deepEqual(initial, { content: 'Fixture source text' });
        const text = 'Revised fixture source text';
        const result = await review(act('skill.fileWrite', { path, content: text }), {
          detail: /Revised fixture source text/u,
          beforeDecision: async () => assert.equal(await readFile(path, 'utf8'), 'Fixture source text'),
        });
        assert.deepEqual(result, { path, bytes: Buffer.byteLength(text) });
        assert.equal(await readFile(path, 'utf8'), text);
        assert.equal(await readFile(decoy, 'utf8'), 'Fixture decoy text');
      });
    } finally {
      await browser(() => { delete window.coverageSkill; });
    }
  });

test('The selected terminal skill runs the exact reviewed offline command but not an undeclared executable',
  ['skill.terminal'], async () => {
    const fakeGh = join(fixture.host.profile, '..', 'bin', 'gh');
    const executed = join(fixture.host.profile, '..', 'gh-version-ran.txt');
    await writeFile(fakeGh, `#!/bin/sh
[ "$#" -eq 1 ] && [ "$1" = "--version" ] || exit 64
printf 'fixture gh 1.0\n' > "${executed}"
printf 'fixture gh 1.0\n'
`, { mode: 0o700 });
    await browser(async () => {
      const { plugins } = window.difm;
      await plugins.importSkill({ source: 'hermes', skill: 'github' });
      await plugins.enableSkill({ source: 'hermes', skill: 'github', grants: ['terminal'] });
      window.coverageSkill = 'github';
    });
    try {
      await fixture.turn(async (turn) => {
        const { act } = commands(turn);
        const result = await review(act('skill.terminal', { command: 'gh', arguments: ['--version'] }), {
          detail: /--version/u, beforeDecision: () => assert.rejects(readFile(executed), { code: 'ENOENT' }),
        });
        assert.deepEqual(result, { code: 0, stdout: 'fixture gh 1.0\n', stderr: '' });
        await assert.rejects(act('skill.terminal', { command: 'claude', arguments: ['--version'] }), (error) => {
          assert.match(error.message, /DIFM_INPUT.*operation.*skill\.terminal.*executable claude.*declared prerequisites/u);
          assert.doesNotMatch(error.message, /Check the fields and try again/u);
          return true;
        });
        assert.equal(await readFile(executed, 'utf8'), 'fixture gh 1.0\n');
      });
    } finally {
      await browser(() => { delete window.coverageSkill; });
    }
  });

async function receiptPdf() {
  const pdf = await PDFDocument.create();
  const font = await pdf.embedFont(StandardFonts.Helvetica);
  const page = pdf.addPage([612, 792]);
  page.drawText('Order: 4827', { x: 64, y: 690, size: 24, font });
  return pdf.save();
}

test('A shared plugin ZIP in Library is previewed by name without installing it', ['plugin.previewFile'], async () => {
  const id = 'coverage-preview';
  const archive = zipSync({ 'plugin.json': strToU8(JSON.stringify({
    $schema: 'https://agent-plugins.org/schemas/1.0.0/plugin.schema.json', name: id, version: '1.0.0', description: 'Preview fixture.',
  })), 'skills/preview/SKILL.md': strToU8('---\nname: preview\ndescription: Preview fixture.\n---\nBody.\n') });
  const item = await browser(async (bytes) => {
    const file = new File([new Uint8Array(bytes)], 'coverage-preview.zip', { type: 'application/zip' });
    await window.difm.library.drop({ files: [file] });
    const { items } = await window.difm.library.request({ type: 'list', filter: { query: 'coverage-preview.zip' } });
    await window.difm.library.request({ type: 'share', id: items[0].id, shared: true });
    return items[0].id;
  }, [...archive]);
  await fixture.turn(async (turn) => {
    const { read } = commands(turn);
    const preview = await read('plugin.previewFile', { family: 'agent', reference: 'LIB:' + item });
    assert.equal(preview.name, id);
    assert.ok(preview.files.includes('skills/preview/SKILL.md'));
    assert.equal(preview.token, undefined);
    assert.ok(!(await browser(() => window.difm.plugins.list())).some((plugin) => plugin.name === id));
  });
});

test('Save scanned values with corrections without an approval card', ['file.saveExtraction'],
  async () => {
    const id = await browser(async (bytes) => {
      const file = new File([new Uint8Array(bytes)], 'Coverage receipt.pdf', { type: 'application/pdf' });
      await window.difm.library.drop({ files: [file] });
      const { items } = await window.difm.library.request({ type: 'list', filter: { query: 'Coverage receipt.pdf' } });
      await window.difm.library.request({ type: 'share', id: items[0].id, shared: true });
      return items[0].id;
    }, [...await receiptPdf()]);
    await fixture.turn(async (turn) => {
      const { act, read } = commands(turn);
      const target = { reference: 'LIB:' + id };
      await act('file.ocr', target);
      const { reviewId } = await act('file.extract_fields', { ...target, schema: {
        fields: [{ name: 'Order number', type: 'number', labels: ['Order'] }],
      } });
      const save = { ...target, reviewId, name: 'Coverage order' };
      assert.equal((await read('file.ocrState', target)).sheetId ?? null, null);
      await act('file.saveExtraction', { ...save, corrections: [{ row: 1, column: 'Order number', value: '4828' }] });
      assert.equal((await read('file.ocrState', target)).sheetId, reviewId);
    });
  });

test('Restore an unencrypted backup only after the owner approves replacing their data', ['workspace.backup.restoreLocal'],
  () => fixture.turn(async (turn) => {
    const { act, read } = commands(turn);
    const { id } = await act('workspace.backup.createLocal');
    await assert.rejects(review(act('workspace.backup.restoreLocal', { id }), { detail: /replaces all your current data/u, decide: 'cancel' }),
      /DIFM_APPROVAL/u);
    assert.equal((await read('workspace.backup.list')).pendingRestore, false);
    try {
      assert.equal(await review(act('workspace.backup.restoreLocal', { id }), { title: /Replace your data/u }), true);
      assert.equal((await read('workspace.backup.list')).pendingRestore, true);
    } finally {
      await browser(() => window.difm.backups.cancelRestore());
    }
  }));

async function chooseSkillGroupWithKeyboard({ id, name }) {
  const { page } = fixture;
  const previous = page.viewportSize();
  await page.setViewportSize({ width: 375, height: 800 });
  const draft = page.getByPlaceholder('Ask the assistant to do something…', { exact: true });
  try {
    const prefix = '/skill-group-' + id.slice(0, 8);
    await draft.fill('');
    await draft.pressSequentially(prefix);
    await page.getByRole('option', { name }).waitFor();
    assert.equal(await draft.inputValue(), prefix);
    await draft.press('ArrowDown');
    await draft.press('Enter');
    assert.equal((await draft.inputValue()).trimEnd(), '/skill-group-' + id);
    await draft.fill('');
  } finally {
    if (previous) await page.setViewportSize(previous);
  }
}

test('Skill groups save members, keep their command after a rename, and require approval to delete',
  ['skill.group.list', 'skill.group.save', 'skill.group.delete', 'skill.group.restore'], async () => {
    const renamed = await fixture.turn(async (turn) => {
      const { read, act } = commands(turn);
      const { skills, nextOffset } = await read('skill.group.list', { limit: 2 });
      const members = skills.map(({ key }) => key);
      assert.equal(members.length, 2);
      assert.equal(nextOffset, 2);
      const name = 'Review group ' + randomUUID().slice(0, 8);
      const group = await act('skill.group.save', { name, members });
      const renamed = await act('skill.group.save', { id: group.id, expectedRevision: group.revision, name: name + ' updated', members: members.slice(1) });
      const entry = (await read('skill.group.list', { limit: 2 })).groups.find(({ id }) => id === group.id);
      assert.ok(entry);
      const { memberAvailability, ...saved } = entry;
      assert.deepEqual(saved, renamed);
      assert.deepEqual(memberAvailability.map(({ key }) => key), renamed.members);
      assert.deepEqual(entry.members, members.slice(1));
      return renamed;
    });
    await chooseSkillGroupWithKeyboard(renamed);
    await fixture.turn(async (turn) => {
      const { read, act } = commands(turn);
      assert.deepEqual(await review(act('skill.group.delete', { id: renamed.id, expectedRevision: renamed.revision })), { id: renamed.id });
      const latest = await read('skill.group.list', { limit: 2 });
      assert.ok(!latest.groups.some(({ id }) => id === renamed.id));
      assert.ok(renamed.members.every((key) => latest.skills.some((skill) => skill.key === key)));
      const items = await read('trash.list', { kind: 'Skill group' });
      const trashed = items.find(({ recordId }) => recordId === renamed.id);
      assert.equal(trashed.title, renamed.name);
      const restored = await act('skill.group.restore', { id: trashed.id });
      assert.equal(restored.id, renamed.id);
      assert.ok(restored.revision > renamed.revision);
    });
  });
