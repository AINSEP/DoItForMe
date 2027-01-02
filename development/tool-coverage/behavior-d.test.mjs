import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readdir, readFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { after, before } from 'node:test';
import { isDeepStrictEqual } from 'node:util';
import { strFromU8, unzipSync } from 'fflate';
import { createFixture, expectRecordHref, waitForRecordHref } from './fixture.mjs';
import { bridge, goto, openSurface } from '../../evals/lib/drive.mjs';
import { coverageTests } from './record.mjs';

const test = coverageTests(process.env.DIFM_COVERAGE_EVIDENCE);
let fixture;
before(async () => { fixture = await createFixture(); });
after(async () => { await fixture?.close(); });

const tools = ({ call }) => ({
  invoke: (command, input = {}) => call('execute_delegated_tool', { toolId: command, input }),
  get: (command, input = {}) => call('execute_delegated_tool', { toolId: command, input }),
});

// The shared fixture parses JSON receipts, while the MCP wire sends image replies
// as native content blocks. Read the exact call's wire reply left by the fixture engine.
async function capture(turn, command, input) {
  const request = { toolId: command, input };
  try { await turn.call('execute_delegated_tool', request); }
  catch (error) { if (!(error instanceof SyntaxError)) throw error; }
  const root = dirname(fixture.host.profile);
  for (const dir of await readdir(root, { withFileTypes: true })) {
    if (!dir.isDirectory() || !/^[a-f0-9-]{36}$/u.test(dir.name)) continue;
    const path = join(root, dir.name);
    for (const name of (await readdir(path)).filter((file) => /^\d+-call\.json$/u.test(file))) {
      const args = JSON.parse(await readFile(join(path, name), 'utf8'));
      if (args.name !== 'execute_delegated_tool' || !isDeepStrictEqual(args.arguments, request)) continue;
      const { result, error } = JSON.parse(await readFile(join(path, name.replace('-call', '-result')), 'utf8'));
      assert(!error, error);
      assert(!result.isError, JSON.stringify(result.content));
      return result.content;
    }
  }
  assert.fail('No wire response for ' + command);
}

function row(sql, ...args) {
  const db = new DatabaseSync(join(fixture.host.profile, 'app.db'), { readOnly: true, timeout: 5000 });
  try { return db.prepare(sql).get(...args); }
  finally { db.close(); }
}

const version = ({ id, revision }) => ({ id, revision });
const ids = (items) => items.map(({ id }) => id);
const mediaCount = () => row('SELECT count(*) AS n FROM library_items').n;

async function libraryBytes(id, name, mime) {
  const item = row('SELECT name, mime, sha256 FROM library_items WHERE id = ?', id);
  assert.equal(item?.name, name);
  assert.equal(item.mime, mime);
  const bytes = await readFile(join(fixture.host.profile, 'library', item.sha256));
  assert.equal(createHash('sha256').update(bytes).digest('hex'), item.sha256);
  return bytes;
}

async function sampleImage(color) {
  return fixture.page.evaluate((color) => {
    const canvas = document.createElement('canvas');
    canvas.width = 12;
    canvas.height = 8;
    const context = canvas.getContext('2d');
    context.fillStyle = color;
    context.fillRect(0, 0, 12, 8);
    return canvas.toDataURL();
  }, color);
}

function pngSize(bytes) {
  assert.equal(bytes.subarray(0, 8).toString('hex'), '89504e470d0a1a0a');
  return [bytes.readUInt32BE(16), bytes.readUInt32BE(20)];
}

const structured = (title) => ({ layout: 'title', title, subtitle: 'Coverage briefing', notes: '' });

test('Slides draft explains the export lock and retries with the saved content', ['deck.update_slide', 'deck.export'], async () => {
  const { page } = fixture;
  const deck = await fixture.turn(turn => tools(turn).invoke('deck.create', {
    title: 'Save before export', slides: [structured('Original heading')],
  }));
  await goto({ page, route: 'slides/' + deck.id });
  await page.getByLabel('Slide title', { exact: true }).fill('Revised heading');
  const exportButton = page.getByRole('button', { name: 'Export PPTX' });
  await page.getByText(/Export is unavailable.*Save slide/u).waitFor();
  for (const name of ['Export PPTX', 'Export PDF', 'Export slide PNG']) {
    assert(await page.getByRole('button', { name }).isDisabled());
  }
  await page.getByRole('button', { name: 'Save slide' }).click();
  await page.getByText('Saved', { exact: true }).first().waitFor();
  assert(await exportButton.isEnabled());
  const [download] = await Promise.all([page.waitForEvent('download'), exportButton.click()]);
  const pptx = unzipSync(await readFile(await download.path()));
  const xml = strFromU8(pptx['ppt/slides/slide1.xml']);
  assert.match(xml, /Revised heading/u);
  assert.doesNotMatch(xml, /Original heading/u);
});

for (const surface of ['main', 'dock']) test('Slides exports by ID without leaving ' + surface, ['deck.export'], async () => {
  const { page } = fixture;
  const title = 'Briefing ' + surface;
  const deck = await fixture.turn(turn => tools(turn).invoke('deck.create', { title, slides: [structured('Saved ' + surface)] }));
  const chat = await openSurface({ page, surface });
  const original = page.url();
  const routes = [];
  const record = frame => { if (frame === page.mainFrame()) routes.push(frame.url()); };
  page.on('framenavigated', record);
  try {
    const file = await fixture.turn(turn => tools(turn).invoke('deck.export', { ...version(deck), format: 'pptx' }));
    assert.deepEqual(routes, []);
    assert.equal(page.url(), original);
    assert(await chat.isVisible());
    assert.equal(file.revision, deck.revision);
    assert.equal(file.path, '/library/' + file.libraryId);
    const pptx = unzipSync(await libraryBytes(file.libraryId, title + '.pptx',
      'application/vnd.openxmlformats-officedocument.presentationml.presentation'));
    assert.match(strFromU8(pptx['ppt/slides/slide1.xml']), new RegExp('>Saved ' + surface + '<', 'u'));
  } finally { page.off('framenavigated', record); }
});

test('Slides edits a saved briefing by stable IDs, restores a removal, presents it and exports the deck',
  ['deck.create', 'deck.list', 'deck.get', 'deck.add_slide', 'deck.update_slide', 'deck.duplicate_slide',
    'deck.move_slide', 'deck.move_to', 'deck.remove_slide', 'deck.undo', 'deck.apply_theme', 'deck.rename',
    'deck.open', 'deck.save', 'deck.present', 'deck.export'],
  () => fixture.turn(async (turn) => {
    const { invoke, get } = tools(turn);
    let current = await invoke('deck.create', { title: 'Harbor briefing', slides: [structured('Cover'), structured('Budget')] });
    const decoy = await invoke('deck.create', { title: 'Harbor briefing backup', slides: [structured('Backup only')] });
    const read = async (id = current.id) => get('deck.get', { id });
    const backup = await read(decoy.id);
    const [cover, budget] = ids(current.slides);
    const list = await get('deck.list', { query: ' HARBOR BRIEFING ' });
    assert.deepEqual(new Set(ids(list.decks)), new Set([current.id, decoy.id]));
    assert.deepEqual(list.decks.find(({ id }) => id === current.id),
      { ...version(current), title: 'Harbor briefing', slug: 'harbor-briefing', theme: 'paper', slideCount: 2 });
    assert.deepEqual((await read()).slides.map(({ title }) => title), ['Cover', 'Budget']);
    assert.deepEqual(JSON.parse(row('SELECT draft FROM office_slide_decks WHERE id = ?', current.id).draft).slides.map(({ content }) => content.title),
      ['Cover', 'Budget']);
    const edit = async (command, input, expected) => {
      const before = current.revision;
      current = await invoke('deck.' + command, { ...version(current), ...input });
      const persisted = await read();
      assert.equal(persisted.revision, before + 1);
      assert.equal(persisted.revision, current.revision);
      const order = ids(persisted.slides);
      assert.deepEqual(order, expected(order));
      return persisted;
    };
    const readSlide = async (slideId) => (await get('deck.get', { id: current.id, slideId })).slide;
    const budgetBefore = await readSlide(budget);
    await edit('add_slide', { slide: structured('Schedule'), afterSlideId: cover }, ([, added]) => [cover, added, budget]);
    const [, schedule] = ids(current.slides);
    assert(![cover, budget].includes(schedule));
    const patch = { title: 'Departure schedule', subtitle: 'Leave at 09:30', notes: 'Confirm the tide window.' };
    await edit('update_slide', { slideId: schedule, patch }, () => [cover, schedule, budget]);
    assert.deepEqual(await readSlide(schedule), { id: schedule, content: { layout: 'title', ...patch } });
    await edit('duplicate_slide', { slideId: schedule }, ([, , duplicate]) => [cover, schedule, duplicate, budget]);
    const duplicate = current.slides[2].id;
    assert(![cover, budget, schedule].includes(duplicate));
    assert.deepEqual((await readSlide(duplicate)).content, (await readSlide(schedule)).content);
    await edit('move_slide', { slideId: budget, direction: 'up' }, () => [cover, schedule, budget, duplicate]);
    await edit('move_to', { slideId: budget, position: 1 }, () => [budget, cover, schedule, duplicate]);
    await edit('remove_slide', { slideId: duplicate }, () => [budget, cover, schedule]);
    await edit('undo', {}, () => [budget, cover, schedule, duplicate]);
    assert.deepEqual(await readSlide(budget), budgetBefore);
    const order = () => [budget, cover, schedule, duplicate];
    assert.equal((await edit('apply_theme', { theme: 'midnight' }, order)).theme, 'midnight');
    assert.equal((await edit('rename', { title: 'Harbor departure' }, order)).title, 'Harbor departure');
    assert.deepEqual(await read(decoy.id), backup);

    const opened = await get('deck.open', { id: current.id });
    assert.equal(opened.route, '/slides/harbor-departure');
    assert.equal(row('SELECT id FROM office_slide_decks WHERE slug = ?', opened.slug).id, current.id);
    assert.equal((await get('deck.open', { id: 'Harbor departure' })).id, current.id);
    assert.equal((await get('deck.open', { id: 'slides/harbor-departure' })).id, current.id);
    await fixture.page.waitForURL('**' + opened.route);
    assert.deepEqual(await get('deck.save'), { ...version(current), title: 'Harbor departure', saved: true });
    const presented = await get('deck.present', { slideId: schedule, mode: 'audience' });
    expectRecordHref(fixture, presented.route, '/slides/' + current.id + '/present/audience/' + schedule);
    await waitForRecordHref(fixture, '/slides/' + current.id + '/present/audience/' + schedule);

    const file = await invoke('deck.export', { format: 'pptx' });
    assert.equal(file.revision, current.revision);
    assert.equal(file.path, '/library/' + file.libraryId);
    const pptx = unzipSync(await libraryBytes(file.libraryId, 'Harbor departure.pptx',
      'application/vnd.openxmlformats-officedocument.presentationml.presentation'));
    assert.match(strFromU8(pptx['ppt/slides/slide1.xml']), />Budget</u);
    assert.match(strFromU8(pptx['ppt/slides/slide3.xml']), /Departure schedule[\s\S]*Leave at 09:30/u);
    assert(!Object.keys(pptx).some((name) => name === 'ppt/slides/slide5.xml'));
    assert.doesNotMatch(strFromU8(pptx['ppt/slides/slide3.xml']), /Backup only/u);
    assert.deepEqual(await read(decoy.id), backup);
  }));

test('An HTML deck saves shared style and returns the exact slide markup and notes without touching its neighbor',
  ['deck.set_style', 'deck.save_markup', 'deck.capture'], async () => {
    const targetPng = await sampleImage('#a30020');
    const decoyPng = await sampleImage('#006000');
    await fixture.turn(async (turn) => {
      const { invoke, get } = tools(turn);
      const created = await invoke('deck.create', { title: 'Arrivals review', slides: [
        { layout: 'html', title: 'Arrival map', html: '<main><h1>Arrival map</h1></main>' },
        { layout: 'html', title: 'Terminal map', html: '<main><h1>Terminal map</h1></main>' },
      ] });
      const [target, decoy] = ids(created.slides);
      const styled = await invoke('deck.set_style', { ...version(created),
        style: { colors: { accent: '#9b1234' }, header: '<strong>Harbor operations</strong>' } });
      const style = (await get('deck.get', { id: created.id })).style;
      assert.equal(style.colors.accent, '#9b1234');
      assert.equal(style.header, '<strong>Harbor operations</strong>');
      assert.equal(styled.revision, created.revision + 1);
      const mark = (slideId, dataUrl, note) => ({ ...version(styled), slideId, dataUrl, note });
      const decoyMark = mark(decoy, decoyPng, 'Keep the terminal gate.');
      const targetMark = mark(target, targetPng, 'Move the arrival arrow.');
      for (const input of [decoyMark, targetMark]) await invoke('deck.save_markup', input);
      for (const { slideId, revision, note, dataUrl } of [targetMark, decoyMark]) {
        assert.deepEqual({ ...row('SELECT revision, note, data FROM office_slide_review_markups WHERE deck_id = ? AND slide_id = ?',
          styled.id, slideId) }, { revision, note, data: dataUrl });
        const content = await capture(turn, 'deck.capture', { ...version(styled), slideId, markup: true });
        assert.deepEqual(content, [
          { type: 'image', mimeType: 'image/png', data: dataUrl.split(',')[1] },
          { type: 'text', text: 'Markup on deck revision ' + revision + '. Notes: ' + note },
        ]);
      }
      assert.deepEqual(pngSize(Buffer.from(targetPng.split(',')[1], 'base64')), [12, 8]);
    });
  });

test('Slides formats a saved HTML slide for reading without editing it',
  ['deck.format_html'], () => fixture.turn(async (turn) => {
    const { invoke, get } = tools(turn);
    const html = '<main><h1>Tide table</h1><ul><li>06:10</li><li>18:40</li></ul></main>';
    const deck = await invoke('deck.create', { title: 'Tide times', slides: [{ layout: 'html', title: 'Tide table', html }] });
    const [slideId] = ids(deck.slides);
    const saved = () => ({ ...row('SELECT * FROM office_slide_decks WHERE id = ?', deck.id) });
    const before = saved();
    assert.deepEqual(await get('deck.format_html', { id: deck.id, slideId }), {
      html: '<main>\n  <h1>Tide table</h1>\n  <ul>\n    <li>06:10</li>\n    <li>18:40</li>\n  </ul>\n</main>',
    });
    assert.deepEqual(saved(), before);
    assert.equal((await get('deck.get', { id: deck.id, slideId })).slide.content.html, html);
  }));

// Observe the application's real approval card without replacing any tool or
// command handler. Submit the browser bridge decision the card itself exposes.
async function observeApprovalCards() {
  await fixture.page.evaluate(() => {
    const fetch = window.fetch;
    window.coverageApprovalCard = null;
    window.fetch = async (input, init) => {
      const response = await fetch(input, init);
      if (input !== '/__difm/ag-ui' || !response.ok) return response;
      const { threadId } = JSON.parse(init.body);
      const stream = response.clone().body.pipeThrough(new TextDecoderStream());
      void (async () => {
        let buffer = '';
        for await (const chunk of stream) {
          buffer += chunk;
          let end;
          while ((end = buffer.indexOf('\n\n')) !== -1) {
            const line = buffer.slice(0, end).split('\n').find((part) => part.startsWith('data: '));
            buffer = buffer.slice(end + 2);
            if (!line) continue;
            const event = JSON.parse(line.slice(6));
            if (event.name !== 'difm.ext.mcp-ui') continue;
            const resource = event.value?.resource;
            if (!resource?.uri?.startsWith('ui://difm/approval/')) continue;
            const exchangeId = /"__exchangeId"\s*:\s*"([a-f0-9-]{36})"/u.exec(resource.text)?.[1];
            if (exchangeId) window.coverageApprovalCard = { threadId, exchangeId, text: resource.text };
          }
        }
      })().catch(() => {}); // The fixture itself already checks the original stream.
      return response;
    };
    window.restoreCoverageFetch = () => {
      window.fetch = fetch;
      delete window.coverageApprovalCard;
      delete window.restoreCoverageFetch;
    };
  });
}

async function approve(request, target, beforeApproval) {
  const result = request();
  void result.catch(() => {});
  const pending = await fixture.page.waitForFunction(() => window.coverageApprovalCard, null, { timeout: 8000 });
  const { threadId, exchangeId, text } = await pending.jsonValue();
  await pending.dispose();
  assert.match(text, new RegExp(target.id, 'u'));
  beforeApproval();
  const answer = await fixture.page.evaluate(async ({ conversationId, __exchangeId }) => {
    window.coverageApprovalCard = null;
    return window.difm.chat.approvals.recordDecision({ conversationId, answer: { __exchangeId, decision: 'confirm' } });
  }, { conversationId: threadId, __exchangeId: exchangeId });
  assert.deepEqual(answer, { delivered: true });
  return result;
}

test('Slides moves the named deck to Trash only after approval', ['deck.delete'], async () => {
  await observeApprovalCards();
  try {
    await fixture.turn(async (turn) => {
      const { invoke, get } = tools(turn);
      const title = 'Retired itinerary';
      const deck = await invoke('deck.create', { title, slides: [structured('Departure')] });
      const trash = () => row('SELECT title FROM trash_items WHERE record_id = ?', deck.id);
      const removed = await approve(() => invoke('deck.delete', version(deck)), { id: title }, () => {
        assert.equal(row('SELECT revision FROM office_slide_decks WHERE id = ?', deck.id).revision, deck.revision);
        assert.equal(trash(), undefined);
      });
      assert.deepEqual(removed, { id: deck.id, deleted: true });
      assert.equal(trash().title, title);
      assert(!ids((await get('deck.list', { query: title })).decks).includes(deck.id));
    });
  } finally { await fixture.page.evaluate(() => window.restoreCoverageFetch()); }
});

const tableDraft = (title, rows) => ({
  spec: { title, root: 'table', nodes: [{ id: 'table', component: 'DataTable', label: 'Dock manifest',
    props: { title: 'Dock assignments', columns: ['Boat', 'Dock'], rows: [] } }] },
  bindings: [{ node: 'table', slot: 'rows', source: { kind: 'query', command: 'view.params' }, select: ['assignments'],
    refresh: { mode: 'onOpen' } }],
  params: { assignments: rows },
});

test('Views discovers a table, places and inspects live data, edits and undoes it, toggles its pin and trashes the exact page',
  ['view.catalog', 'view.place', 'view.get', 'view.inspect', 'view.update', 'view.pin', 'view.undo', 'view.list', 'view.delete'],
  async () => {
    await observeApprovalCards();
    try {
      await fixture.turn(async (turn) => {
        const { invoke, get } = tools(turn);
        const discovery = await get('view.catalog', { component: 'DataTable' });
        assert.deepEqual(discovery.components.map(({ name, children }) => [name, children]), [['DataTable', false]]);
        assert.equal(discovery.components[0].props.properties.rows.type, 'array');
        assert.deepEqual(discovery.taskListBinding.select, ['rows']);
        assert.equal(discovery.taskListBinding.source.command, 'tasks.list');

        const draft = tableDraft('Harbor manifest', [['Kestrel', 'Dock 2'], ['Lark', 'Dock 4']]);
        const target = await invoke('view.place', draft);
        const backup = await invoke('view.place', tableDraft('Harbor manifest backup', [['Heron', 'Dock 9']]));
        assert.notEqual(target.surfaceId, backup.surfaceId);
        assert.match(target.surfaceId, /^[a-f0-9-]{36}$/u);
        const read = (id) => get('view.get', { id });
        const inspect = (target) => get('view.inspect', version(target));
        const original = await read(target.id);
        assert.deepEqual(original.spec, draft.spec);
        assert.deepEqual(original.bindings, draft.bindings);
        assert.deepEqual(original.params, draft.params);
        assert.equal(original.saved, false);
        assert.deepEqual(await get('view.get', { route: target.route }), original);
        const byTitle = row('SELECT draft, saved FROM editable_views WHERE id = ?', target.id);
        assert.deepEqual(JSON.parse(byTitle.draft), draft);
        assert.equal(byTitle.saved, 0);
        const table = (report) => report.components.find(({ node }) => node === 'table');
        const initial = await inspect(target);
        assert.equal(initial.id, target.id);
        assert.deepEqual(initial.bindingErrors, []);
        assert(initial.visibleLabels.includes('Dock assignments') || initial.visibleLabels.includes('Dock manifest'));
        assert.deepEqual(table(initial), { node: 'table', component: 'DataTable', visible: true, sampleRows: draft.params.assignments, rowCount: 2 });

        // Publish through the real page lifecycle so view.pin and view.undo address saved views.
        const saved = await invoke('page.manage', { action: 'save', ...version(target) });
        await invoke('page.manage', { action: 'save', ...version(backup) });
        const decoy = await read(backup.id);
        const pinned = await invoke('view.pin', { ...version(saved), pinned: true });
        assert.equal(pinned.pinned, true);
        assert.equal(row('SELECT pinned FROM editable_views WHERE id = ?', target.id).pinned, 1);
        const listed = await get('view.list');
        assert.deepEqual(listed.filter(({ id }) => [target.id, backup.id].includes(id)).map(({ id, pinned, title }) => [id, pinned, title]),
          [[target.id, true, 'Harbor manifest'], [backup.id, false, 'Harbor manifest backup']]);

        const nextRows = [['Kestrel', 'Dock 7'], ['Lark', 'Dock 4'], ['Swift', 'Dock 8']];
        const updated = await invoke('view.update', { ...version(pinned), patches: [
          { op: 'title', value: 'Harbor manifest revised' },
          { op: 'setParam', name: 'assignments', value: nextRows },
        ] });
        assert.equal(updated.revision, pinned.revision + 1);
        assert.equal((await read(target.id)).spec.title, 'Harbor manifest revised');
        assert.deepEqual(table(await inspect(updated)).sampleRows, nextRows);

        await approve(() => invoke('view.undo', version(updated)), updated, () => {
          assert.equal(row('SELECT revision FROM editable_views WHERE id = ?', updated.id).revision, updated.revision);
        });
        const undone = await read(target.id);
        assert.equal(undone.revision, updated.revision + 1);
        assert.deepEqual(undone.spec, original.spec);
        assert.deepEqual(table(await inspect(undone)).sampleRows, draft.params.assignments);
        assert.deepEqual(await read(backup.id), decoy);

        const unpinned = await invoke('view.pin', { ...version(undone), pinned: false });
        assert.equal(row('SELECT pinned FROM editable_views WHERE id = ?', target.id).pinned, 0);
        await approve(() => invoke('view.delete', version(unpinned)), { id: original.spec.title }, () => {});
        assert.equal(row('SELECT title FROM trash_items WHERE record_id = ?', target.id).title, original.spec.title);
        assert(!(await get('view.list')).some(({ id }) => id === target.id));
        assert((await get('view.list', { trashed: true })).some(({ id, trashed }) => id === target.id && trashed));
        assert.deepEqual(await read(backup.id), decoy);
      });
    } finally { await fixture.page.evaluate(() => window.restoreCoverageFetch()); }
  });

test('Widget discovery returns the enabled board schema and template upgrade merges into only the selected page',
  ['widget.search', 'view.templateUpgrade'], async () => {
    const [tracker, budget] = await fixture.page.evaluate(async () => {
      const install = async (contribution) => {
        const review = await window.difm.views.request({ type: 'templateReview', contribution });
        if (review.blockers.length) throw new Error(review.blockers.join('\n'));
        return window.difm.views.request({ type: 'templateInstall', token: review.token });
      };
      return [await install('workspace-starter/tracker'), await install('workspace-starter/budget')];
    });
    assert.equal(tracker.source, 'template:workspace-starter/tracker@1.0.0');
    assert.equal(budget.source, 'template:workspace-starter/budget@1.0.0');

    const stored = ({ id }) => row('SELECT revision, draft, page_meta FROM editable_views WHERE id = ?', id);
    const intro = (draft) => draft.spec.nodes.find(({ id }) => id === 'intro').props;
    const current = stored(tracker);
    const templateText = intro(JSON.parse(current.draft)).text;
    // Simulate a previous installation by saving synthetic old provenance in this throwaway profile.
    const prevDraft = JSON.parse(current.draft);
    intro(prevDraft).text = 'Use the old daily board.';
    const meta = JSON.parse(current.page_meta);
    meta.source = 'template:workspace-starter/tracker@0.9.0';
    meta.template = { ...meta.template, version: '0.9.0', base: prevDraft };
    const db = new DatabaseSync(join(fixture.host.profile, 'app.db'), { timeout: 5000 });
    try {
      db.prepare('UPDATE editable_views SET draft = ?, page_meta = ? WHERE id = ?')
        .run(JSON.stringify(prevDraft), JSON.stringify(meta), tracker.id);
    } finally { db.close(); }

    const decoy = stored(budget);
    await observeApprovalCards();
    try {
      await fixture.turn(async (turn) => {
        const { invoke, get } = tools(turn);
        const found = await get('widget.search', { query: 'kanban' });
        assert.deepEqual(found.map(({ qualifiedId }) => qualifiedId), ['workspace-starter/board']);
        const [widget] = found;
        assert.equal(widget.title, 'Status Board');
        assert.equal(widget.version, '1.0.0');
        assert.equal(widget.enabled, true);
        assert.deepEqual(widget.contexts, ['page', 'chat']);
        assert.equal(widget.bindingSlots.cards.type, 'array');
        assert.deepEqual(widget.propsSchema.required, ['title', 'columns']);
        assert.deepEqual(await get('widget.search', { query: 'no-such-fixture-widget' }), []);

        const title = 'Harbor team tracker';
        const edited = await invoke('view.update', { ...version(tracker), patches: [{ op: 'title', value: title }] });
        const baseline = stored(tracker);
        assert.equal(intro(JSON.parse(baseline.draft)).text, 'Use the old daily board.');
        const preview = await invoke('view.templateUpgrade', { ...version(edited), apply: false });
        assert.equal(preview.version, '1.0.0');
        assert.match(preview.digest, /^[a-f0-9]{64}$/u);
        assert.deepEqual(preview.conflicts, []);
        assert.equal(preview.draft.spec.title, title);
        assert.equal(intro(preview.draft).text, templateText);
        assert.deepEqual(stored(tracker), baseline);
        const upgrade = () => invoke('view.templateUpgrade', { ...version(edited), digest: preview.digest, apply: true });
        await approve(upgrade, edited, () => assert.deepEqual(stored(tracker), baseline));
        const result = await get('view.get', { id: tracker.id });
        assert.equal(result.revision, edited.revision + 1);
        assert.equal(result.source, tracker.source);
        assert.equal(result.spec.title, title);
        assert.equal(intro(result).text, templateText);
        assert.deepEqual(stored(budget), decoy);
        assert.deepEqual(await invoke('view.templateUpgrade', { ...version(result), apply: false }), { version: '1.0.0', conflicts: [] });
      });
    } finally { await fixture.page.evaluate(() => window.restoreCoverageFetch()); }
  });

test('Playground saves, reads, renames, duplicates and pins one chart without mutating the decoy',
  ['visualization.save', 'visualization.list', 'visualization.change'], () => fixture.turn(async (turn) => {
    const { invoke, get } = tools(turn);
    const rows = [{ name: 'North', value: 7 }, { name: 'South', value: 12 }];
    const spec = { chart: { style: 'bar', title: 'Harbor usage', series: 'Departures', rows } };
    const backup = { chart: { style: 'line', title: 'Harbor usage backup', rows: [{ name: 'East', value: 99 }] } };
    const { id } = await invoke('visualization.save', spec);
    const { id: decoy } = await invoke('visualization.save', backup);
    assert.notEqual(id, decoy);
    const list = () => get('visualization.list');
    const revision = (chartId) => createHash('sha256').update(row('SELECT spec FROM saved_visualizations WHERE id = ?', chartId).spec).digest('hex').slice(0, 16);
    const saved = await list();
    assert.deepEqual(saved.find((chart) => chart.id === id), { id, revision: revision(id), spec, slug: 'harbor-usage' });
    assert.equal(JSON.parse(row('SELECT spec FROM saved_visualizations WHERE id = ?', id).spec).chart.title, spec.chart.title);
    const change = (action, options) => invoke('visualization.change', { action, id, ...options });
    await change('rename', { title: 'Harbor departures' });
    const renamed = { chart: { ...spec.chart, title: 'Harbor departures' } };
    assert.deepEqual((await list()).find((chart) => chart.id === id).spec, renamed);
    const { id: copy } = await change('duplicate', { title: 'Harbor departures copy' });
    assert(![id, decoy].includes(copy));
    const { id: viewId } = await change('pin', { title: 'Harbor chart page' });
    const view = row('SELECT draft, pinned FROM editable_views WHERE id = ?', viewId);
    assert.equal(view.pinned, 1);
    assert.equal(JSON.parse(view.draft).spec.title, 'Harbor chart page');
    assert.deepEqual(JSON.parse(view.draft).spec.nodes.find(({ component }) => component === 'Chart').props.rows, rows);
    const after = await list();
    assert.deepEqual(after.find((chart) => chart.id === id), { id, revision: revision(id), spec: renamed, viewId, slug: 'harbor-departures' });
    assert.deepEqual(after.find((chart) => chart.id === copy), { id: copy, revision: revision(copy), slug: 'harbor-departures-copy', spec: { chart: { ...spec.chart, title: 'Harbor departures copy' } } });
    assert.deepEqual(after.find((chart) => chart.id === decoy), { id: decoy, revision: revision(decoy), spec: backup, slug: 'harbor-usage-backup' });
  }));

test('Views samples list the built-in samples and load fresh editable copies, saving one only when asked',
  ['view.samples.list', 'view.samples.load'], () => fixture.turn(async (turn) => {
    const { invoke, get } = tools(turn);
    const samples = await get('view.samples.list');
    const week = samples.find(({ id }) => id === 'tasks-this-week');
    assert.deepEqual(week, { id: 'tasks-this-week', title: 'Tasks due this week', purpose: 'Every open task due this week, soonest first.' });
    assert.equal(new Set(samples.map(({ id }) => id)).size, samples.length);
    const draft = await invoke('view.samples.load', { sample: 'tasks-this-week' });
    const again = await invoke('view.samples.load', { sample: 'tasks-this-week' });
    assert.notEqual(again.id, draft.id, 'each load makes a new copy');
    assert.deepEqual({ title: draft.title, saved: draft.saved, route: draft.route }, { title: 'Tasks due this week', saved: false, route: `/views?tab=new&view=${draft.id}` });
    assert.equal(row('SELECT saved FROM editable_views WHERE id = ?', draft.id).saved, 0);
    assert.equal(JSON.parse(row('SELECT draft FROM editable_views WHERE id = ?', draft.id).draft).spec.title, 'Tasks due this week');
    const kept = await invoke('view.samples.load', { sample: 'tasks-this-week', save: true });
    assert.equal(kept.saved, true);
    assert.equal(row('SELECT saved FROM editable_views WHERE id = ?', kept.id).saved, 1);
    const saved = (await get('view.list')).map(({ id }) => id);
    assert(saved.includes(kept.id), 'a copy loaded with save: true is listed as saved');
    assert(!saved.includes(draft.id), 'an unsaved copy stays out of the saved list');
    assert.deepEqual(await get('view.samples.list'), samples, 'loading copies never changes the samples');
  }));

test('Playground canvas places, moves, removes and restores a card, then saves, finds, edits and reopens it by notes',
  ['playground.canvas.list', 'playground.canvas.add', 'playground.canvas.move', 'playground.canvas.remove', 'playground.canvas.restore',
    'playground.canvas.undo', 'playground.canvas.redo',
    'visualization.saveCard', 'visualization.search', 'visualization.open'], () => fixture.turn(async (turn) => {
    const { invoke, get } = tools(turn);
    const spec = { chart: { style: 'bar', title: 'Pier tickets', rows: [{ name: 'Mon', value: 4 }, { name: 'Tue', value: 9 }] } };
    const decoySpec = { chart: { style: 'line', title: 'Pier decoy', rows: [{ name: 'Mon', value: 1 }] } };
    const first = await invoke('playground.canvas.add', { spec });
    const decoy = await invoke('playground.canvas.add', { spec: decoySpec });
    assert.deepEqual({ w: first.w, h: first.h }, { w: 12, h: 10 });
    const apart = decoy.x >= first.x + first.w || decoy.y >= first.y + first.h;
    assert(apart, 'an unplaced card lands in a free slot instead of on top of the last card');
    assert.deepEqual(await invoke('playground.canvas.move', { id: first.id, x: 2, y: 9, w: 10 }), { id: first.id, x: 2, y: 9, w: 10, h: 10 });
    assert.deepEqual({ ...row('SELECT x, y, w, h FROM playground_canvas WHERE id = ?', first.id) }, { x: 2, y: 9, w: 10, h: 10 });
    const board = await get('playground.canvas.list');
    assert.equal(board.columns, 24);
    assert.deepEqual(board.cards.find((card) => card.id === first.id), { id: first.id, spec, x: 2, y: 9, w: 10, h: 10 });
    const place = () => ({ ...row('SELECT x, y, w, h FROM playground_canvas WHERE id = ?', first.id) });
    await invoke('playground.canvas.move', { id: first.id, x: 0, y: 30 });
    assert.equal((await invoke('playground.canvas.undo', {})).status, 'undone');
    assert.deepEqual(place(), { x: 2, y: 9, w: 10, h: 10 });
    assert.equal((await invoke('playground.canvas.redo', {})).status, 'redone');
    assert.deepEqual(place(), { x: 0, y: 30, w: 10, h: 10 });
    await invoke('playground.canvas.undo', {});
    await invoke('playground.canvas.remove', { id: decoy.id });
    assert.equal((await get('playground.canvas.list')).cards.some((card) => card.id === decoy.id), false);
    await invoke('playground.canvas.restore', { id: decoy.id });
    assert.deepEqual((await get('playground.canvas.list')).cards.find((card) => card.id === decoy.id)?.spec, decoySpec);

    const saved = await invoke('visualization.saveCard', { cardId: first.id, name: 'Ticket count', description: 'Weekday pier sales', notes: 'Counted at the kiosk' });
    assert.equal(saved.cardId, first.id);
    assert.equal(row('SELECT saved_id FROM playground_canvas WHERE id = ?', first.id).saved_id, saved.id);
    assert.deepEqual({ ...row('SELECT name, description, notes FROM saved_visualizations WHERE id = ?', saved.id) },
      { name: 'Ticket count', description: 'Weekday pier sales', notes: 'Counted at the kiosk' });
    const found = await get('visualization.search', { query: 'kiosk weekday' });
    assert.deepEqual(found.map(({ id }) => id), [saved.id]);
    assert.equal(found[0].name, 'Ticket count');
    assert.deepEqual(await get('visualization.search', { query: 'kiosk decoy' }), []);
    await invoke('visualization.change', { action: 'edit', id: saved.id, name: 'Pier tickets by day', notes: 'Recounted' });
    assert.deepEqual((await get('visualization.search', { query: 'recounted' })).map(({ id, name }) => ({ id, name })), [{ id: saved.id, name: 'Pier tickets by day' }]);
    const resaved = await invoke('visualization.saveCard', { cardId: first.id, name: 'Pier tickets final' });
    assert.equal(resaved.id, saved.id, 'saving a linked card again updates the same saved chart');
    const opened = await invoke('visualization.open', { id: saved.id, x: 0, y: 20 });
    assert.equal(opened.savedId, saved.id);
    assert.deepEqual({ ...row('SELECT spec, saved_id, x, y FROM playground_canvas WHERE id = ?', opened.id) },
      { spec: JSON.stringify(spec), saved_id: saved.id, x: 0, y: 20 });
  }));

test('Media generation reaches the credential boundary without creating files for either provider-backed action',
  ['image.generate', 'video.generate'], () => fixture.turn(async (turn) => {
    const { call } = turn;
    const { invoke } = tools(turn);
    const starting = mediaCount();
    for (const [command, input] of [
      ['image.generate', { prompt: 'A postcard of a quiet harbor', provider: 'openai', count: 2 }],
      ['video.generate', { prompt: 'A slow pan across the harbor', seconds: 3, resolution: '1080p' }],
    ]) {
      const description = await call('describe_tool', { id: command });
      assert.match(description.description, /Connect the requested provider in API Keys/u);
      await assert.rejects(invoke(command, input), /DIFM_HUMAN_REQUIRED.*workspace operator/u);
      assert.equal(mediaCount(), starting);
    }
  }));

test('an exported PowerPoint file opens again as an editable deck', ['deck.import'], () => fixture.turn(async (turn) => {
  const { invoke } = tools(turn);
  const deck = await invoke('deck.create', { title: 'Round trip', slides: [structured('Carried over')] });
  const file = await invoke('deck.export', { ...version(deck), format: 'pptx' });
  const imported = await invoke('deck.import', { source: file.reference });
  assert.notEqual(imported.id, deck.id);
  const { slide } = await invoke('deck.get', { id: imported.id, slideId: imported.slides[0].id });
  assert.match(slide.content.html, />Carried over</u);
}));

async function verifyDirectAndRestored(route, visible) {
  const { page, host } = fixture;
  await page.goto('about:blank');
  await page.goto(host.url + route);
  await visible(page);
  await page.reload();
  await visible(page);
}

test('Direct and restored routes show saved charts and rich-text notes in Spanish', [], async () => {
  const { page } = fixture;
  const invoke = (id, input) => bridge({ page, call: 'commands.invoke', input: { id, input }, confirmDialogs: false });
  const title = 'Harbor sample chart';
  const card = await invoke('playground.canvas.add', {
    spec: { chart: { title, style: 'bar', rows: [{ name: 'Monday', value: 4 }, { name: 'Tuesday', value: 9 }] } },
  });
  const saved = await invoke('visualization.saveCard', { cardId: card.id, name: title });
  const note = await invoke('note.create', { title: 'Harbor sample note', body: 'A **formatted sample** note.' });
  await bridge({ page, call: 'appData.saveDisplay', input: { locale: 'es' }, confirmDialogs: false });
  await verifyDirectAndRestored('/playground?tab=saved&chart=' + saved.id, async () => {
    const plot = page.getByRole('figure', { name: title }).locator('svg.recharts-surface');
    await plot.waitFor({ state: 'visible' });
    await page.getByRole('button', { name: 'Abrir en el lienzo' }).waitFor({ state: 'visible' });
  });
  await verifyDirectAndRestored('/office-docs?id=' + note.id, async () => {
    const editor = page.locator('[contenteditable="true"]').filter({ hasText: 'formatted sample' });
    const formatted = editor.locator('strong');
    await formatted.waitFor({ state: 'visible' });
    assert.equal(await formatted.innerText(), 'formatted sample');
    await page.waitForFunction(() => document.documentElement.lang === 'es');
  });
});
