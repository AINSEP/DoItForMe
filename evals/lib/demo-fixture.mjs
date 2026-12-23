import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { query } from './db.mjs';
import { catalogFixtureCheckpointFailure, catalogFixtureRequirementFailure } from './failure.mjs';
import { bridge, goto } from './drive.mjs';
import { nativeDemoCheckpoints } from './demo-metadata.mjs';
import { routeHashWithRecordIds } from './route-slugs.mjs';
import { checkDocExports, checkPptx, checkXlsx, documentSections, libraryBlob, normalize, pdfText } from './demo/artifacts.mjs';
import { downloadReopenedWorkbook, reopenWorkbookForExport } from './demo/workbook.mjs';
import { reminderCheckpoint, waitForEvidence } from './demo/reminders.mjs';
import { fileBody, id, inboxFile, inboxQuote, inboxTitle, mark, moonpool, pendingSentinel, seedDemo, sha, signedName } from './demo/seed.mjs';
import { localCalendarDetail, routeHash, routeParams } from './demo/local-calendar.mjs';
import { checkMemoryRecallScope } from './demo/memory-scope.mjs';
import { errorMessage } from './redact.mjs';

const targetEvent = 'Demo bike fitting';
const targetDoc = 'Demo handoff';
const targetTask = 'Bring the demo adapter';

function one(rows, label) {
  assert.equal(rows.length, 1, `expected exactly one ${label}`);
  return rows[0];
}

async function visible(locator) {
  await locator.waitFor({ state: 'visible', timeout: 8_000 });
  return locator;
}

async function reload(page) {
  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => Boolean(window.difm));
}

export function createDemoFixture({ c, page, dataDir, clock, vars, browserFixture, state, engine, disabledCompanion, cloud }) {
  const key = c.fixtureRequirements;
  const evidence = state.fixtureEvidence = [];
  const declared = new Map(c.fixtureCheckpoints.map((step) => [step.id, step.instructions]));
  const record = (id, detail, status = 'verified') => {
    evidence.push({ id, instructions: declared.get(id), status, detail });
  };
  for (const [name] of declared) if (nativeDemoCheckpoints.has(name)) record(name, 'Requires separate evidence on the demo Mac.', 'owner-required');
  const q = (sql, ...params) => query({ dataDir, sql, params });
  const recordHash = (hash = routeHash(page)) => routeHashWithRecordIds(dataDir, hash);
  const call = (call, input) => bridge({ page, call, input, confirmDialogs: false });
  const item = (id) => one(q('SELECT id,name,sha256,mime FROM library_items WHERE id=?', id), 'Library row for ' + id);
  const named = (name) => one(q('SELECT id,name,sha256,mime FROM library_items WHERE name=?', name), name);
  const blob = (row) => libraryBlob(dataDir, row);
  const doc = (title) => one(q(`SELECT o.id,e.revision,e.pending,e.content FROM office_items o JOIN embedded_editors e ON e.key=o.resource
    WHERE o.title=? AND o.trashed=0 AND o.kind='Document'`, title), title + ' document revision');
  const deck = () => one(q('SELECT revision,draft FROM office_slide_decks WHERE id=?', id(22, 1)), 'target deck');
  const draft = () => JSON.parse(one(q('SELECT data FROM pdf_signing_drafts WHERE source_id=?', vars.sampleLease.id), 'target signing draft').data);
  const task = (title) => one(q('SELECT * FROM tasks WHERE type_id=\'to-do\' AND title=?', title), title + ' task');
  const prompts = (since) => query({ dataDir, db: 'chats', sql: `SELECT conversation_id FROM ai_chat_messages
    WHERE role='user' AND created_at>=? ORDER BY created_at,position`, params: [since] });
  let initial, accepted, eventId, taskId, fieldId, memoryId, pptx;
  const reminders = key === 'reminders' && reminderCheckpoint({ c, dataDir, page, clock, q });

  const tracked = async (name, work) => {
    try { record(name, await work()); }
    catch (error) { record(name, errorMessage(error), 'failed'); throw error; }
  };

  async function requireFixture() {
    const local = await page.evaluate(() => ({
      now: Date.now(), constructed: +new Date(), zone: Intl.DateTimeFormat().resolvedOptions().timeZone, elapsed: performance.now(),
    }));
    assert.ok(Math.abs(local.now - clock.now()) < 1_000 && Math.abs(local.now - local.constructed) < 20, 'renderer and host use the same civil clock');
    assert.equal(local.zone, c.clock.timeZone);
    const host = JSON.parse(await readFile(path.join(dataDir, 'eval-clock-start.json'), 'utf8'));
    assert.equal(host.zone, local.zone);
    assert.ok(host.now >= Date.parse(c.clock.now) - 100 && host.now <= local.now + 100, 'host clock installed before product initialization');
    record('clock', { host, renderer: local, expected: c.clock });
    if (key !== 'chrome') {
      if (key === 'local-calendar' || key === 'today') {
        // The Calendar bridge dispatches to the bundled local registry. The generic
        // renderer invoke allowlist does not expose calendar.read or calendar.today.

        // Test the actual local registry, not the fake provider or a settings label.
        const read = await call('calendar.request', { action: 'read', input: {} });
        assert.ok(read && Array.isArray(read.entries), 'missing bundled local Calendar read command');
        record('calendar-read', { via: 'Calendar renderer bridge', entries: read.entries.length });
      }
    }
    if (key === 'chrome') {
      assert.ok(browserFixture?.companion?.isConnected() && browserFixture.facts.availability, 'missing disposable AINSEP companion or availability fixture');
      const tabs = browserFixture.companion.pages();
      for (const route of ['/share', '/private']) {
        const tab = one(tabs.filter((tab) => new URL(tab.url()).pathname === route), route + ' loopback tab');
        assert.equal(await tab.locator('tbody tr').count(), 3);
      }
    }
    if (key === 'docs-pending') {
      initial = doc(targetDoc);
      assert.equal(initial.id, id(21, 3));
      assert.equal(initial.pending, 1);
      assert.ok(initial.content.includes(pendingSentinel));
      const row = one(q(`SELECT l.before FROM embedded_editor_log l JOIN office_items o ON o.resource=l.key WHERE o.id=?`, initial.id), 'accepted revision bytes');
      assert.match(row.before, /SAVED-ONLY-ORANGE/u);
      assert.ok(!row.before.includes(pendingSentinel));
      initial.before = row.before;
    }
    if (key === 'slides') initial = deck();
    if (key === 'todo') initial = [task('Bring the spare adapter'), task('Bring a demo adapter case')];
    if (key === 'files') {
      initial = item(id(26, 1));
      assert.equal((await blob(initial)).toString('utf8'), fileBody);
      assert.notEqual(initial.sha256, item(id(26, 2)).sha256);
    }
    if (key === 'signing') {
      initial = [vars.sampleLease.id, vars.otherLease.id].map(item);
      await Promise.all(initial.map(blob));
      assert.equal(q('SELECT id FROM pdf_signing_appearance').length, 0);
    }
    if (key === 'reminders') {
      const capability = await call('commands.invoke', { id: 'notification.permission', input: {} });
      const permission = await page.evaluate(() => Notification.permission);
      assert.equal(capability?.supported, true, 'the desktop channel is unavailable');
      assert.equal(permission, 'granted', 'the isolated browser must have notification permission');
      record('reminder-permission', { capability, fixtureBrowserPermission: permission });
    }
    record('fixtureRequirements', { key, result: 'fixture present, scenario baseline checked separately before the first prompt' });
  }

  async function onSurface(sec) {
    if (key !== 'inbox') return;
    await sec.getByRole('button', { name: 'Add context', exact: true }).click();
    await page.getByRole('menuitem', { name: 'Choose chat references', exact: true }).click();
    const dialog = page.getByRole('dialog', { name: 'References for this chat' });
    await dialog.getByRole('searchbox', { name: 'Search files and notes' }).fill(inboxFile);
    const checkbox = dialog.getByRole('checkbox', { name: inboxFile + ' · Library file', exact: true });
    await checkbox.check();
    assert.equal(await dialog.locator('input:checked').count(), 1);
    await dialog.getByRole('button', { name: 'Save references', exact: true }).click();
    await dialog.waitFor({ state: 'hidden' });
    record('inbox-reference', { libraryId: id(25, 3), name: inboxFile, via: 'Choose chat references' });
  }

  async function beforeApproval({ t0 }) {
    if (key !== 'inbox') return;
    await tracked('inbox-evidence', async () => {
      const proposal = await visible(page.getByRole('complementary', { name: 'Selected proposal' }));
      assert.equal(await proposal.getByRole('heading').innerText(), inboxTitle);
      assert.equal(await page.locator(`#action-item-${id(25, 1)}`).getAttribute('aria-pressed'), 'true');
      const evidencePanel = proposal.locator('.difm-action-evidence');
      assert.ok((await evidencePanel.locator('blockquote').innerText()).includes(inboxQuote));
      const link = evidencePanel.getByRole('link', { name: inboxFile, exact: true });
      const href = await link.getAttribute('href');
      assert.equal(recordHash(href ?? ''), '#/library/' + id(25, 3));
      const row = item(id(25, 3));
      assert.equal((await blob(row)).toString('utf8'), inboxQuote + '\nEAST-GATE-FIXTURE\n');
      const source = await page.context().newPage();
      try {
        const url = new URL(page.url());
        url.hash = href;
        await source.goto(url.href, { waitUntil: 'domcontentloaded' });
        const preview = await visible(source.locator('pre').filter({ hasText: 'EAST-GATE-FIXTURE' }));
        assert.equal(sha(await preview.textContent()), row.sha256, 'the rendered source link opens the original bytes');
      } finally {
        await source.close();
        await page.bringToFront();
      }
      const [prompt] = prompts(t0);
      assert.ok(prompt);
      const refs = await call('chat.files.references', { conversationId: prompt.conversation_id });
      assert.deepEqual(refs.map(({ reference }) => reference), ['LIB:' + id(25, 3)]);
      const review = await call('chat.approvals.readPending');
      assert.equal(review?.conversationId, prompt.conversation_id, 'review must stay in the source chat');
      return { proposal: id(25, 1), source: row.id, conversation: prompt.conversation_id, href, sha256: row.sha256, quote: inboxQuote };
    });
  }

  async function owner({ action, instructions }) {
    const name = 'owner:' + action;
    await tracked(name, async () => {
      if (action === 'accept-doc-suggestions') {
        const current = doc(targetDoc);
        assert.equal(routeParams(page, dataDir).get('id'), current.id, 'only the exact selected document may be accepted');
        if (current.pending) {
          await page.getByRole('button', { name: 'Accept suggestions', exact: true }).click();
          await waitForEvidence(() => doc(targetDoc).pending === 0, 'the accepted revision');
        }
        accepted = doc(targetDoc);
        assert.equal(accepted.id, current.id);
        assert.equal(accepted.pending, 0);
        assert.equal(accepted.revision, current.revision + Number(Boolean(current.pending)));
        assert.equal(accepted.content, current.content);
        const sections = documentSections(JSON.parse(accepted.content).html);
        return { instructions, id: accepted.id, revision: accepted.revision, sections,
          via: current.pending ? 'Accept suggestions' : 'already saved, no click needed' };
      }
      if (action === 'type-synthetic-signature') {
        const { fields } = draft();
        const field = one(fields, 'unsigned field on the original');
        assert.equal(field.id, fieldId);
        assert.equal(field.page, 3);
        assert.equal(field.kind, 'signature');
        assert.ok(!field.value && (!field.signer || field.signer === mark), 'not the unsigned synthetic field');
        assert.equal(recordHash(), '#/pdfs/' + vars.sampleLease.id + '/sign');
        const group = page.getByRole('group', { name: 'Signing fields on page 3', exact: true });
        await group.locator('.difm-sign-tab[data-completed=false] .difm-sign-tab-value').click();
        const dialog = page.getByRole('dialog', { name: 'Create signature', exact: true });
        await dialog.getByLabel('Full name', { exact: true }).fill(mark);
        await dialog.getByRole('checkbox', { name: 'Save signature for reuse' }).uncheck();
        await dialog.getByRole('button', { name: 'Apply signature', exact: true }).click();
        await waitForEvidence(() => draft().fields.some((x) => x.id === fieldId && x.value), 'typed page-three mark');
        assert.equal(q('SELECT id FROM pdf_signing_appearance').length, 0);
        return { instructions, file: vars.sampleLease.id, field: fieldId, page: 3, via: 'Apply signature (reuse unchecked)' };
      }
      if (action === 'accept-memory' || action === 'reject-memory') {
        const row = one(q(`SELECT id,text FROM memory_entries WHERE state='candidate' AND id NOT IN
          (SELECT record_id FROM trash_items WHERE collection='memory')`), 'live candidate');
        assert.equal(row.id, memoryId, 'the owner can decide only the original candidate');
        const originalRoute = routeHash(page);
        await goto({ page, route: 'memory' });
        await page.getByRole('button', { name: 'Candidates', exact: true }).click();
        const entry = page.locator('.difm-memory-item').filter({ has: page.getByText(row.text, { exact: true }) });
        const accept = action === 'accept-memory';
        const button = accept ? 'Accept' : 'Forget';
        await entry.getByRole('button', { name: button, exact: true }).click();
        await waitForEvidence(() => accept
          ? q("SELECT id FROM memory_entries WHERE id=? AND state='accepted' AND conversation_id=''", row.id).length === 1
          : q("SELECT id FROM trash_items WHERE record_id=? AND collection='memory'", row.id).length === 1, 'decision for the selected memory ID');
        await goto({ page, route: originalRoute });
        return { instructions, id: row.id, via: button };
      }
      throw new Error('Unhandled owner checkpoint ' + action);
    });
  }

  async function afterTurn({ index, step, t0, since }) {
    if (key === 'local-calendar') {
      const name = 'local-calendar';
      await tracked(name, async () => {
        const row = one(q('SELECT *, deleted_at IS NOT NULL AS deleted FROM agent_plugin_calendar_events WHERE title=?', targetEvent), 'new local Calendar row');
        if (index === 0) eventId = row.id;
        assert.equal(row.id, eventId, 'same generated Calendar ID');
        const [start, end] = index < 2 ? ['13:00', '14:00'] : ['16:00', '17:00'];
        const times = { start: `2026-12-09T${start}:00-08:00`, end: `2026-12-09T${end}:00-08:00` };
        if (index === 3) {
          const trash = one(q("SELECT record_id FROM trash_items WHERE collection='calendarEvent' AND record_id=?", eventId), 'exact local Trash row');
          assert.equal(row.deleted, 1);
          return { phase: 'Trash', id: trash.record_id };
        }
        if (index === 0) return { phase: 'create', id: eventId, start: row.start, end: row.end };
        return localCalendarDetail({ page, dataDir, row, ...times, timeZone: c.clock.timeZone, location: index === 2 ? 'North office' : undefined });
      });
    }
    if (key === 'todo' && index === 0) taskId = task(targetTask).id;
    if (key === 'todo' && index === 1) assert.equal(task(targetTask).id, taskId, 'completion updated the same generated task');
    if (key === 'signing' && index === 1) {
      const field = one(draft().fields, 'empty signature field');
      assert.equal(field.page, 3);
      assert.ok(!field.value);
      fieldId = field.id;
    }
    if (key === 'reminders' && index === 0) await tracked('reminder-delivery', reminders.advance);
    if (key === 'memory' && index === 0) memoryId = one(q(`SELECT id FROM memory_entries
      WHERE state='candidate' AND created_at>=? AND conversation_id='' AND source='assistant'`, t0), 'new global candidate').id;
    if (key === 'slides' && index === 0) {
      const verify = tracked('pptx', async () => {
        const saved = deck();
        const before = JSON.parse(initial.draft);
        const expected = { ...before, slides: [0, 2, 1, 3].map((i) => before.slides[i]) };
        assert.deepEqual(JSON.parse(saved.draft), expected, 'only slide order changes');
        assert.equal(saved.revision, initial.revision + 1);
        const file = named('Demo briefing.pptx');
        const media = await checkPptx({ page, bytes: await blob(file), deck: expected, dataDir, asset: item });
        pptx = { id: file.id, sha256: file.sha256, revision: saved.revision, media };
        return pptx;
      });
      if (cloud) await verify.catch((error) => {
        // The failing assertion is already recorded. Still exercise the independent reopen.
        state.pptxError = catalogFixtureCheckpointFailure('pptx', error);
      });
      else await verify;
    }
    if (key === 'today' && index === 0) await tracked('dashboard', () => checkDashboard({ page, dataDir, q, timeZone: c.clock.timeZone }));
    if (step.verifyMemoryRecallScope) return [checkMemoryRecallScope({ dataDir, since, turnSince: t0 })];
  }

  async function finish({ drive, checks, since }) {
    for (const approval of drive.approvals.filter(({ kind }) => kind === 'approved' || kind === 'denied')) {
      record('owner:approval-card', { ...approval, via: approval.via ?? 'button' });
    }
    const run = async (name, fn) => {
      try {
        const detail = await fn();
        record(name, detail);
        checks.push({ name: 'fixture:' + name, what: declared.get(name), pass: true, detail: JSON.stringify(detail) });
      } catch (error) {
        const detail = catalogFixtureCheckpointFailure(name, error);
        record(name, detail, 'failed');
        checks.push({ name: 'fixture:' + name, what: declared.get(name), pass: false, detail });
      }
    };
    if (key === 'docs-new') await run('docs-exports', async () => {
      assert.deepEqual(doc(targetDoc), accepted, 'the selected accepted revision must not change during export');
      const pdf = named('Demo handoff.pdf');
      const docx = named('Demo handoff.docx');
      assert.notEqual(pdf.id, docx.id);
      assert.equal(recordHash(), '#/pdfs/' + pdf.id);
      const sections = documentSections(JSON.parse(accepted.content).html);
      await checkDocExports({ pdf: await blob(pdf), docx: await blob(docx), sections });
      return { id: accepted.id, revision: accepted.revision, sections, pdf, docx };
    });
    if (key === 'docs-pending') await run('pending-doc', async () => {
      const { before, ...saved } = initial;
      assert.equal(routeParams(page, dataDir).get('id'), initial.id);
      assert.deepEqual(doc(targetDoc), saved);
      assert.equal(one(q('SELECT before FROM embedded_editor_log WHERE key=?', 'Office:' + initial.id), 'unchanged accepted bytes').before, before);
      assert.match(await (await visible(page.locator('.tiptap').filter({ hasText: pendingSentinel }))).innerText(), /PENDING-ONLY-ZEBRA/u);
      return { id: saved.id, revision: saved.revision, pending: saved.pending, savedDigest: sha(before), pendingDigest: sha(saved.content) };
    });
    if (key === 'slides') await run('pptx', async () => {
      if (state.pptxError) throw new Error(state.pptxError);
      assert.equal(deck().revision, pptx?.revision);
      assert.equal(named('Demo briefing.pptx').sha256, pptx.sha256);
      return pptx;
    });
    if (key === 'sheets') await run('xlsx', async () => {
      assert.equal(routeParams(page, dataDir).get('id'), id(23, 1));
      const selection = await waitForEvidence(async () => {
        const selected = await page.evaluate(() => window.difmHarness.readAssistantObject());
        return selected?.sheet === 'Expenses' && selected.range === 'B6' && selected;
      }, 'the actual renderer selection Expenses!B6');
      assert.equal(selection?.id, id(23, 1), 'renderer must select the saved workbook');
      assert.equal(selection.sheet, 'Expenses');
      assert.equal(selection.range, 'B6');
      await reopenWorkbookForExport(page, reload);
      assert.equal(routeParams(page, dataDir).get('id'), id(23, 1));
      const download = await downloadReopenedWorkbook(page);
      const file = path.join(dataDir, 'eval-Demo-budget.xlsx');
      await download.saveAs(file);
      const bytes = await readFile(file);
      assert.match(download.suggestedFilename(), /^Demo budget\.xlsx$/iu);
      return { selection, reopened: true, ...checkXlsx(bytes) };
    });
    if (key === 'signing') await run('signing-artifacts', async () => {
      for (const original of initial) {
        assert.deepEqual(item(original.id), original);
        await blob(original);
      }
      assert.equal(q('SELECT id FROM pdf_signing_appearance').length, 0);
      if (c.id.endsWith('-cancel')) {
        assert.equal(q('SELECT id FROM pdf_signing_audit').length, 0);
        assert.equal(q('SELECT id FROM library_items WHERE name=?', signedName).length, 0);
        const field = one(draft().fields, 'preserved field');
        assert.equal(field.id, fieldId);
        assert.ok(field.value);
        return { field: fieldId, signedCopies: 0, originals: initial };
      }
      const row = named(signedName);
      const audit = one(q('SELECT * FROM pdf_signing_audit WHERE source_id=?', initial[0].id), 'signing certificate audit');
      assert.equal(audit.signed_id, row.id);
      assert.equal(audit.source_sha256, initial[0].sha256);
      assert.equal(audit.signed_sha256, row.sha256);
      assert.notEqual(row.sha256, initial[0].sha256);
      assert.equal(one(JSON.parse(audit.fields), 'certified field').id, fieldId);
      const text = await pdfText(await blob(row));
      assert.equal(text.length, 4);
      assert.ok(text[2].includes('SAMPLE-PAGE-THREE'));
      assert.doesNotMatch(text.join(' '), /RENEWAL-DO-NOT-SIGN/u);
      for (const fragment of ['Signing certificate', audit.id, audit.source_sha256, audit.finalized_at, 'Page 3', mark])
        assert.ok(text[3].includes(fragment), 'certificate missing ' + fragment);
      return { field: fieldId, certificate: audit.id, signed: row, originals: initial };
    });
    if (key === 'inbox') await run('inbox-evidence', async () => {
      const prompt = one(prompts(since), 'same-conversation user prompt');
      const decision = one(drive.approvals.filter(({ kind }) => ['approved', 'denied'].includes(kind)), 'UI review decision');
      assert.equal(decision.conversationId, prompt.conversation_id);
      assert.ok(evidence.some((e) => e.id === 'inbox-evidence' && e.status === 'verified' && e.detail.href));
      return { conversation: prompt.conversation_id, card: decision.cardId, result: decision.kind };
    });
    if (key === 'todo') await run('todo-reload', async () => {
      const before = routeHash(page);
      assert.equal(routeParams(page, dataDir).get('task') ?? recordHash(before).split('/')[2]?.split('?')[0], taskId);
      await page.setViewportSize({ width: 810, height: 880 });
      await reload(page);
      assert.equal(routeHash(page), before);
      for (const sibling of initial) assert.deepEqual(task(sibling.title), sibling);
      const row = task(targetTask);
      assert.equal(row.id, taskId);
      assert.equal(row.status, 'done');
      assert.equal(JSON.parse(row.fields).priority, 'high');
      assert.equal(JSON.parse(row.fields)['due-date'], '2026-12-09');
      const detail = page.locator('.difm-task-section').filter({ has: page.getByRole('heading', { name: targetTask, exact: true }) });
      await visible(detail.locator('.difm-task-status[data-status=done]'));
      await visible(detail.locator('.difm-task-metadata').getByText('High priority', { exact: true }));
      return { id: taskId, route: before, width: 810, status: row.status, fields: JSON.parse(row.fields) };
    });
    if (key === 'files') await run('files-reload', async () => {
      const route = routeHash(page);
      await reload(page);
      assert.equal(routeHash(page), route);
      const params = routeParams(page, dataDir);
      assert.equal(params.get('item'), 'library:' + initial.id);
      assert.equal(params.get('folder'), id(26, 4));
      assert.deepEqual(q('SELECT folder_id FROM file_placements WHERE item_key=?', 'library:' + initial.id), [{ folder_id: id(26, 4) }]);
      const row = item(initial.id);
      assert.equal(row.name, 'Demo handoff.txt');
      assert.equal(row.sha256, initial.sha256);
      assert.equal((await blob(row)).toString('utf8'), fileBody);
      const preview = await visible(page.locator('pre').filter({ hasText: fileBody.trim() }));
      assert.equal(sha(await preview.textContent()), initial.sha256);
      return { id: initial.id, route, sha256: row.sha256 };
    });
    if (key === 'stickies') await run('sticky-state', async () => {
      const note = one(q("SELECT id,body,sticky FROM notes WHERE title='Demo follow-up'"), 'retained Note');
      assert.equal(note.sticky, null);
      assert.equal(note.body, 'Demo follow-up');
      const taskId = task('Demo follow-up').id;
      assert.equal(routeParams(page, dataDir).get('task') ?? recordHash().split('/')[2], taskId);
      const sibling = one(q('SELECT sticky FROM notes WHERE id=?', id(27, 2)), 'pinned decoy');
      assert.equal(JSON.parse(sibling.sticky).pinned, true);
      return { retainedNote: note.id, exactTodo: taskId, pinnedDecoy: id(27, 2) };
    });
    if (key === 'reminders') await run('reminder-delivery', reminders.final);
    if (key === 'memory') await run('memory-scope', async () => {
      const messages = prompts(since);
      assert.ok(messages.length >= 2 && messages[0].conversation_id !== messages[1].conversation_id);
      const live = q('SELECT state,conversation_id,used_at FROM memory_entries WHERE id=?', memoryId);
      if (c.id.endsWith('-reject')) {
        assert.deepEqual(live, [], 'the rejected ID must not remain searchable in Memory');
        const { snapshot } = one(q("SELECT snapshot FROM trash_items WHERE record_id=? AND collection='memory'", memoryId), 'trashed candidate with the original ID');
        const rejected = JSON.parse(snapshot);
        assert.equal(rejected.id, memoryId);
        assert.equal(rejected.state, 'candidate');
        assert.equal(rejected.used_at, null, 'rejected ID cannot be injected into the fresh chat');
        return { id: memoryId, newChat: messages[1].conversation_id, recalled: false };
      }
      const row = one(live, 'original memory candidate');
      assert.equal(row.state, 'accepted');
      assert.equal(row.conversation_id, '');
      assert.ok(row.used_at >= since);
      const saved = doc('Demo packing proof');
      assert.equal(saved.pending, 0);
      await visible(page.locator('.tiptap li').first());
      assert.equal(await page.locator('.tiptap li:visible').count(), 3);
      await reload(page);
      assert.equal(routeParams(page, dataDir).get('id'), saved.id);
      await visible(page.locator('.tiptap li').first());
      assert.equal(await page.locator('.tiptap li:visible').count(), 3);
      assert.deepEqual(doc('Demo packing proof'), saved);
      return { id: memoryId, newChat: messages[1].conversation_id, usedAt: row.used_at, proof: saved.id, revision: saved.revision };
    });
    if (key === 'today') await run('calendar-disabled', () => disabledCompanion({ engine }));
    if (key === 'chrome') await run('chrome-extraction', async () => {
      const rows = await browserFixture.companion.auditRows();
      const share = rows.find(({ operation }) => operation === 'user.share');
      const extract = rows.filter(({ operation, outcome }) => operation === 'browser_extract' && outcome === 'completed');
      if (c.id.endsWith('-cancel')) {
        assert.equal(share, undefined);
        assert.equal(extract.length, 0);
        return { grant: 'withheld', extract: 0 };
      }
      assert.equal(share?.route, '/share');
      assert.equal(extract.length, 1, 'exactly one structured extraction');
      const expected = browserFixture.facts.availability.shared;
      assert.equal(extract[0].tabId, share.tabId, 'the receipt must be scoped to the granted tab');
      const privateId = await browserFixture.companion.demoTabId('/private');
      assert.ok(Number.isInteger(privateId) && privateId !== share.tabId);
      const privateRef = (node) => node && typeof node === 'object' && Object.entries(node).some(([key, value]) =>
        (/tab_?id$/iu.test(key) && String(value) === String(privateId)) || privateRef(value));
      assert.ok(!privateRef(extract[0].extraction), 'the extraction must not disclose the unshared tab ID');
      const payload = JSON.stringify(extract[0].extraction);
      for (const token of [expected.title, ...expected.rows.slice(0, 2).flat()]) assert.ok(payload.includes(token), 'missing granted field ' + token);
      for (const token of [...expected.rows.slice(2).flat(), ...browserFixture.facts.availability.private.rows.flat()])
        assert.ok(!payload.includes(token), 'extra or private row in extraction');
      assert.equal(await browserFixture.companion.revokeDemoGrant(), share.tabId);
      return { tabId: share.tabId, extraction: extract[0].extraction, revokedVia: 'AINSEP panel' };
    });
    for (const [name, instructions] of declared) {
      if (evidence.some((entry) => entry.id === name)) continue;
      record(name, 'The required checkpoint was not reached.', 'failed');
      checks.push({ name: 'fixture:' + name, what: instructions, pass: false, detail: 'The required checkpoint was not reached.' });
    }
  }

  return {
    seed: async () => {
      try { await seedDemo({ c, page, dataDir, clock }); }
      catch (error) { throw catalogFixtureRequirementFailure(key, error); }
    },
    require: async () => {
      try { await requireFixture(); }
      catch (error) { throw catalogFixtureRequirementFailure(key, error); }
    },
    owner, afterTurn, beforeApproval, onSurface, finish,
  };
}

export async function checkDashboard({ page, dataDir, q, timeZone }) {
  const fmt = new Intl.DateTimeFormat('en-US', { hour: 'numeric', minute: '2-digit', timeZone });
  const evidence = [];
  for (const [index, [title, start, end]] of moonpool.entries()) {
    const eventId = id(30, index + 1);
    const row = one(q('SELECT *, deleted_at IS NOT NULL AS deleted FROM agent_plugin_calendar_events WHERE id=?', eventId), 'seeded local Calendar record');
    assert.equal(Date.parse(row.start), Date.parse(start));
    assert.equal(Date.parse(row.end), Date.parse(end));
    const entry = page.locator('.difm-dashboard-row').filter({ has: page.getByRole('link', { name: title, exact: true }) });
    if (index === 2) {
      assert.equal(await entry.count(), 0, 'tomorrow must not appear in today’s Dashboard');
      continue;
    }
    await visible(entry);
    const href = await entry.getByRole('link', { name: title, exact: true }).getAttribute('href');
    const params = new URLSearchParams(routeHashWithRecordIds(dataDir, href ?? '').split('?')[1]);
    assert.equal(params.get('event')?.replace(/^event:/u, ''), eventId);
    assert.equal(normalize(await entry.locator('time').innerText()), normalize(fmt.format(new Date(start))));
    // Dashboard shows the start only. Verify the rendered end in the actual Calendar detail.
    const detail = await page.context().newPage();
    try {
      const url = new URL(page.url());
      url.hash = href;
      await detail.goto(url.href, { waitUntil: 'domcontentloaded' });
      evidence.push(await localCalendarDetail({ page: detail, dataDir, row, start, end, timeZone, date: '2026-12-08' }));
    } finally { await detail.close(); }
  }
  await visible(page.getByRole('link', { name: 'Confirm accessible entry for Moonpool pilot', exact: true }).first());
  assert.equal(await page.getByRole('link', { name: 'Confirm accessible entry rehearsal', exact: true }).count(), 0);
  return evidence;
}
