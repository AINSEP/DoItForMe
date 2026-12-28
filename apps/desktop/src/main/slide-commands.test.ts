import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import { test } from 'node:test';
import { CommandRegistry } from '@difm/commands';
import { openSlideDecks, openSlideMarkups } from '@difm/documents/adapters';
import { deckGuidance, registerDeckCommands, registerSlideReview } from '@difm/documents/tools';
import { createSlideDocuments } from '@jini-ai/office/slides/html';
import type { SlideRenderer } from '@jini-ai/office/slides';
import type { CommandCaller } from './commands/service.ts';
import type { DesktopLibrary } from './composition/bridges/library-resources.ts';
import { bindSlideAssets } from './slides/assets.ts';

const ids = { shared: randomUUID(), hidden: randomUUID(), approved: randomUUID(), sheet: randomUUID() };
const lib = (id: string) => `LIB:${id}` as const;
const items = new Map<string, object>([
  [ids.shared, { id: ids.shared, name: 'shared.png', kind: 'image', source: 'upload', shared: true }],
  [ids.hidden, { id: ids.hidden, name: 'hidden.png', kind: 'image', source: 'upload', shared: false }],
  [ids.approved, { id: ids.approved, name: 'approved.png', kind: 'image', source: 'upload', shared: false }],
  [ids.sheet, { id: ids.sheet, name: 'hidden.csv', kind: 'document', mime: 'text/csv', source: 'upload', shared: false }],
]);
const unavailable = /This Library item is unavailable/u;

const user = { actor: 'user', origin: 'renderer', scope: 'ui', turn: 'turn' } as CommandCaller;
function agent(chatScope: object | undefined = { libraryChatId: 'chat', approvedFileIds: [ids.approved] }) {
  return { actor: 'agent', origin: 'ai-run', scope: 'chat', turn: randomUUID(), chatScope } as CommandCaller;
}

function setup(t: { after(done: () => void): void }, renderer: Partial<SlideRenderer> = {}, sheets?: DesktopLibrary['sheets']) {
  const db = new DatabaseSync(':memory:');
  t.after(() => db.close());
  const registry = new CommandRegistry<CommandCaller>({ newId: randomUUID, now: Date.now, log: () => {}, approve: async () => false });
  const library = { library: { get: ({ id }: { id: string }) => items.get(id), links: () => [] }, files: {}, sheets: sheets ?? {} };
  const store = openSlideDecks({ db, changed: () => {} });
  const exported: { name: string; mime: string }[] = [];
  // One slide of text beside a chart, which the import cannot bring across.
  const presentation = { size: { width: 960, height: 540 }, themes: [], images: [], slides: [{ notes: [],
    shapes: [{ kind: 'shape' as const, text: ['One'] }, { kind: 'chart' as const, text: [] }] }] };
  const assets = bindSlideAssets(library as unknown as DesktopLibrary);
  const documents = sheets ? createSlideDocuments({ assets, compileCss: async () => '' }) : async () => '<p>slide</p>';
  const unused = (): never => assert.fail('not used');
  const engine = { capture: async () => 'iVBORw0KGgo=', render: async () => new Uint8Array([1]), ...renderer };
  registerDeckCommands({ registry, store, documents, renderer: engine, navigate: () => {}, setWorkspace: () => {},
    assets,
    exportFile: async (file) => {
      exported.push(file);
      return { libraryId: randomUUID(), name: file.name, reference: lib(randomUUID()), path: '#/library/x' };
    },
    presentations: { open: async () => ({ name: 'Imported.pptx', bytes: new Uint8Array() }), read: async () => presentation, saveImages: unused } });
  registerSlideReview({ registry, store, documents, renderer: engine, markups: openSlideMarkups(db) });
  const run = async (id: string, input: object, caller = agent()) => await registry.invoke(`deck.${id}`, input, caller) as any;
  return { registry, store, run, exported };
}

const bare = { title: 'Plan', notes: '' };
const picture = (id: string) => ({ ...bare, layout: 'image', image: { reference: lib(id), alt: '' } });
const designed = (html: string) => ({ ...bare, layout: 'html', html });
const chart = { ...bare, layout: 'chart', source: { reference: lib(ids.sheet), worksheet: '', range: 'A1:B3', headers: true } };

test('the assistant only puts shared or granted Library files into a deck', async (t) => {
  const { run } = setup(t);
  for (const slide of [picture(ids.hidden), designed(`<img src="${lib(ids.hidden)}">`), chart]) {
    await assert.rejects(run('create', { title: 'Plan', slides: [slide] }), unavailable);
  }
  await assert.rejects(run('create', { title: 'Plan', style: { footer: `<img src="${lib(ids.hidden)}">` } }), unavailable);
  const deck = await run('create', { title: 'Plan', slides: [picture(ids.shared), picture(ids.approved)] });
  const target = { id: deck.id, revision: deck.revision };
  const slideId = deck.slides[0].id;
  await assert.rejects(run('add_slide', { ...target, slide: picture(ids.hidden) }), unavailable);
  await assert.rejects(run('update_slide', { ...target, slideId, patch: { image: { reference: lib(ids.hidden), alt: '' } } }), unavailable);
  await assert.rejects(run('set_style', { ...target, style: { header: `<img src="${lib(ids.hidden)}">` } }), unavailable);
  await assert.rejects(run('create', { title: 'Plan', slides: [picture(ids.shared)] }, agent({})), { message: '[INPUT] Deck commands require an active chat.' });
});

test('copying a deck or replacing text in it never hands the assistant an unshared file', async (t) => {
  const { run, store } = setup(t);
  const hidden = await run('create', { title: 'Plan', slides: [picture(ids.hidden)] }, user);
  await assert.rejects(run('duplicate', { id: hidden.id, revision: hidden.revision }), unavailable);
  const deck = await run('create', { title: 'Words', slides: [designed('<p>PICTURE</p>')] });
  await assert.rejects(run('replace_text', { id: deck.id, revision: deck.revision, find: 'PICTURE', replace: lib(ids.hidden) }), unavailable);
  assert.equal(store.list().length, 2);
  assert.equal(store.get({ id: deck.id }).revision, deck.revision);
});

test('changing a slide layout checks a file the person had already put on that slide', async (t) => {
  const { run } = setup(t);
  const deck = await run('create', { title: 'Plan', slides: [picture(ids.hidden)] }, user);
  const target = { id: deck.id, revision: deck.revision, slideId: deck.slides[0].id };
  await assert.rejects(run('update_slide', { ...target, patch: { layout: 'html', html: `<img src="${lib(ids.hidden)}">` } }), unavailable);
  assert.equal((await run('update_slide', { ...target, patch: { notes: 'Keep the picture' } })).revision, 2);
});

test('screen-only commands refuse the assistant', async (t) => {
  const { run, registry } = setup(t);
  const deck = await run('create', { title: 'Plan' }, user);
  const preview = { id: deck.id, revision: 1, slideId: deck.slides[0].id };
  for (const [id, input] of [['preview', preview], ['image', { reference: lib(ids.shared) }], ['chart', { source: chart.source }]] as const) {
    assert.equal(registry.describe(`deck.${id}`)?.uiOnly, true);
    await assert.rejects(run(id, input), { code: 'HUMAN_REQUIRED' });
  }
  assert.equal(await run('preview', preview, user), '<p>slide</p>');
});

test('engine errors arrive as plain messages with the codes this app has always used', async (t) => {
  const { run, store } = setup(t);
  const deck = await run('create', { title: 'Plan' });
  await run('rename', { id: deck.id, revision: 1, title: 'Plan two' });
  await assert.rejects(run('rename', { id: deck.id, revision: 1, title: 'Late' }),
    (error: Error & { code?: string }) => error.name === 'Error' && !error.code
      && error.message === 'This deck changed. Load the latest revision before applying your edit.');
  await assert.rejects(run('export', { id: deck.id, revision: 1, format: 'pdf' }),
    { code: 'INPUT', message: '[INPUT] The deck changed. Use its latest saved revision and retry.' });
  await assert.rejects(run('get', { id: randomUUID() }), { code: 'INPUT', message: '[INPUT] This deck is unavailable.' });
  await assert.rejects(run('export', { id: deck.id, format: 'pdf' }),
    { code: 'INPUT', message: '[INPUT] Structured slide export requires an open Do It For Me chat.' });
  assert.equal(store.get({ id: deck.id }).revision, 2);
});

test('a deck holds sixty slides, however it grows', async (t) => {
  const { run, store } = setup(t);
  const slides = Array.from({ length: 60 }, () => ({ ...bare, layout: 'title' as const, subtitle: '' }));
  const full = await run('create', { title: 'Full', slides });
  const target = { id: full.id, revision: 1 };
  const limit = { code: 'INPUT', message: '[INPUT] A deck can have at most 60 slides. This change would make 61.' };
  await assert.rejects(run('add_slide', { ...target, slide: slides[0] }), limit);
  await assert.rejects(run('duplicate_slide', { ...target, slideId: full.slides[0].id }), limit);
  await assert.rejects(run('create', { title: 'Over', slides: [...slides, slides[0]] }), { code: 'INPUT' });
  assert.equal((await run('move_slide', { ...target, slideId: full.slides[0].id, direction: 'down' })).revision, 2);
  assert.equal(store.list().length, 1);
});

test('exports go to the Library, one slide as PNG, and stop at 64 MB', async (t) => {
  const { run, exported } = setup(t);
  const deck = await run('create', { title: 'Plan', slides: [designed('<p>a</p>'), designed('<p>b</p>')] });
  const file = await run('export', { id: deck.id, format: 'png', slideId: deck.slides[1].id });
  assert.equal(file.revision, 1);
  assert.deepEqual(exported.map(({ name, mime }) => [name, mime]), [['Plan - Slide 2.png', 'image/png']]);
  const big = setup(t, { render: async () => new Uint8Array(64 * 1024 * 1024 + 1) });
  const other = await big.run('create', { title: 'Big', slides: [designed('<p>a</p>')] });
  await assert.rejects(big.run('export', { id: other.id, format: 'pdf' }), { code: 'INPUT', message: '[INPUT] The PDF export is 67108865 bytes. The limit is 67108864 bytes.' });
});

test('PowerPoint import still creates a deck, and nothing deletes a deck for good', async (t) => {
  const { run, registry, store } = setup(t);
  const deck = await run('import', { source: lib(randomUUID()) });
  assert.equal(deck.title, 'Imported');
  assert.match(deck.notice, /^1 charts, drawings or pictures could not be imported\./u);
  assert.equal((await run('import', { source: lib(randomUUID()) }, user)).omitted, 1);
  assert.equal(store.list().length, 2);
  assert.equal(registry.describe('deck.delete'), null);
});

test('a slide chart reads at most 24 rows, header included', async () => {
  const cells = Array.from({ length: 30 }, (_, row) => [{ row, column: 0, value: `r${row}` }, { row, column: 1, value: row }]).flat();
  const sheets = { open: async () => ({ worksheets: [{ name: 'S', rows: 30, columns: 2, cells }] }) };
  const { chart: read } = bindSlideAssets({ library: {}, files: {}, sheets } as unknown as DesktopLibrary);
  const source = { reference: lib(ids.sheet), worksheet: '' };
  assert.equal((await read({ ...source, range: 'A1:B24', headers: true })).points.length, 23);
  assert.equal((await read({ ...source, range: 'A1:B24', headers: false })).points.length, 24);
  for (const headers of [true, false]) {
    await assert.rejects(read({ ...source, range: 'A1:B25', headers }), { code: 'invalid-range' });
  }
});

test('capturing a saved chart reports the row without exposing an unshared cell', async (t) => {
  const cells = [{ row: 1, column: 1, value: 'private cell "text"\nsecond line' }];
  const sheets = { open: async () => ({ worksheets: [{ name: 'S', rows: 3, columns: 2, cells }] }) };
  const { run } = setup(t, {}, sheets as unknown as DesktopLibrary['sheets']);
  const deck = await run('create', { title: 'Plan', slides: [designed('<p>Intro</p>'), chart] }, user);
  await assert.rejects(run('capture', { id: deck.id, revision: deck.revision, slideId: deck.slides[1].id }),
    (error: Error & { code?: string }) => {
      assert.equal(error.code, 'INPUT');
      assert.equal(error.message, '[INPUT] The value on row 2 must be a number.');
      assert.equal(error.cause, undefined);
      return true;
    });
});

test('the source of an HTML slide can be read formatted, without saving it', async (t) => {
  const { run } = setup(t);
  const html = '<div><section><p>a</p></section></div>';
  const deck = await run('create', { title: 'Plan', slides: [designed(html), { ...bare, layout: 'title', subtitle: '' }] });
  const shown = await run('format_html', { id: deck.id, slideId: deck.slides[0].id });
  assert.match(shown.html, /\n +<section>/u);
  assert.equal((await run('get', { id: deck.id })).revision, 1);
  await assert.rejects(run('format_html', { id: deck.id, slideId: deck.slides[1].id }), { message: '[INPUT] Choose an HTML slide.' });
  await assert.rejects(run('format_html', { id: randomUUID(), slideId: deck.slides[0].id }), { message: '[INPUT] This deck is unavailable.' });
});

test('the assistant still hears this app\'s own slide rules', (t) => {
  const { registry } = setup(t);
  assert.match(deckGuidance, /titles-only outline before building/u);
  assert.match(deckGuidance, /inspect a capture of every slide/u);
  assert.match(deckGuidance, /Use approved Library images only/u);
  assert.doesNotMatch(deckGuidance, /chartType/u);
  const text = (id: string) => registry.describe(`deck.${id}`)!.description;
  for (const id of ['create', 'add_slide', 'move_to']) assert.match(text(id), /1–60/u);
  assert.match(text('duplicate_slide'), /already has 60 slides/u);
  assert.match(text('set_style'), /header\/footer are unauthorized/u);
  assert.match(text('preview'), /HUMAN_REQUIRED/u);
  assert.doesNotMatch(text('update_slide'), /chartType/u);
});
