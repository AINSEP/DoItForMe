import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { test, type TestContext } from 'node:test';
import { CommandRegistry } from '@difm/commands';
import { createSqliteDeckFixture, openSlideDecks, registerDeckCommands, runDeckPersistenceContractTests } from '@difm/documents/testing';
import type { CommandCaller } from './commands/service.ts';
import { migrateSlideSlugs } from './slide-slug-migration.ts';

const deckId = '22000000-0000-4000-8000-000000000001';
const unexpected = (): never => assert.fail('Read-only deck commands must not render, export, or ask for approval.');

async function migratedDb(t: TestContext) {
  const dir = await mkdtemp(path.join(tmpdir(), 'difm-slide-deck-store-'));
  const file = path.join(dir, 'app.db');
  const db = new DatabaseSync(file);
  t.after(async () => { db.close(); await rm(dir, { recursive: true, force: true }); });
  await migrateSlideSlugs({ db, file });
  return db;
}

test('the deck persistence contract holds on the plain and the real migrated schema', async (t) => {
  runDeckPersistenceContractTests(createSqliteDeckFixture);
  const db = await migratedDb(t);
  runDeckPersistenceContractTests(() => ({ storage: createSqliteDeckFixture(db).storage }));
});

test('registered deck reads and navigation resolve UUIDs, current slugs and retained aliases', async (t) => {
  const db = await migratedDb(t);
  const { storage } = createSqliteDeckFixture(db);
  const slideId = '22000000-0000-4000-8000-000000000002';
  const html = '<div><p><b>One</b> <i>two</i></p></div>';
  storage.insert(deckId, { title: 'Demo briefing', theme: 'paper', slides: [
    { id: slideId, content: { layout: 'html', title: 'Overview', notes: '', html, section: '', footnote: '', chrome: false } },
  ] });
  const store = openSlideDecks({ db, changed: unexpected });
  const registry = new CommandRegistry<CommandCaller>({ newId: randomUUID, now: Date.now, log: () => {}, approve: unexpected });
  const routes: string[] = [];
  registerDeckCommands({
    registry, store, navigate: (route) => routes.push(route), setWorkspace: unexpected,
    assets: { authorize: unexpected, chart: unexpected, image: unexpected }, documents: unexpected,
    renderer: { render: unexpected, capture: unexpected }, exportFile: unexpected,
    presentations: { open: unexpected, read: unexpected, saveImages: unexpected },
  });
  const actor: CommandCaller = { actor: 'agent', origin: 'ai-run', scope: randomUUID(), turn: randomUUID() };
  const invoke = async (name: string, id: string) => await registry.invoke(name, { id }, actor) as
    { id: string; slug: string; route?: string };
  for (const address of [deckId, 'demo-briefing']) {
    assert.equal(storage.read({ id: address })?.id, deckId);
    assert.equal((await invoke('deck.get', address)).id, deckId);
    assert.equal((await invoke('deck.open', address)).route, '#/slides/demo-briefing');
  }
  assert.deepEqual(routes, ['slides/demo-briefing', 'slides/demo-briefing']);
  const beforeFormat = storage.read({ id: deckId });
  assert.deepEqual(await registry.invoke('deck.format_html', { id: deckId, slideId }, actor),
    { html: '<div>\n  <p><b>One</b> <i>two</i></p>\n</div>' });
  assert.deepEqual(storage.read({ id: deckId }), beforeFormat);
  const before = storage.read({ id: deckId })!;
  assert.ok(storage.update({ id: deckId, revision: before.revision }, { ...before.draft, title: 'Renamed briefing' }, []));
  for (const address of ['demo-briefing', 'renamed-briefing', deckId]) {
    assert.equal(storage.read({ id: address })?.slug, 'renamed-briefing');
    assert.equal((await invoke('deck.get', address)).slug, 'renamed-briefing');
    assert.equal((await invoke('deck.open', address)).route, '#/slides/renamed-briefing');
  }
  assert.equal(storage.read({ id: randomUUID() }), undefined);
  assert.equal(storage.read({ id: 'no-such-deck' }), undefined);
});
