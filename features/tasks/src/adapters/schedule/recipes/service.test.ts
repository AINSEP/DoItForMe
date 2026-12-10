import test from 'node:test';
import assert from 'node:assert/strict';
import { scheduleInput, scheduleRecipe, type DesktopScheduleInput } from '@difm/contracts';
import { bindScheduleProposals } from '../proposals.ts';
import { bindScheduleRecipes } from './service.ts';

function fixture() {
  let enabled = true;
  let granted = true;
  let revision = 0;
  let manifestVersion = '1.0.0';
  let sequence = 0;
  let recipe = scheduleRecipe.parse({
    id: 'test-digest', version: 1, title: 'Fixture digest', icon: 'mail-line', description: 'Fixture summary', category: 'test',
    requires: { plugin: 'fixture', tools: ['fixture.read'] }, slots: [],
    template: { name: 'Fixture digest', prompt: 'Read a fixture.', timing: { kind: 'daily', time: '09:00' }, browserAccess: 'none' },
  });
  const now = () => 1_700_000_000_000;
  const created: DesktopScheduleInput[] = [];
  const proposals = bindScheduleProposals({ now, newId: () => String(++sequence), changed: () => {},
    validate: ({ input }) => { scheduleInput.parse(input); }, save: ({ input }) => created.push(input),
    validateConfirmation: (proposal) => recipes.validate(proposal) });
  const plugin = () => ({ id: 'fixture', name: 'Fixture', version: manifestVersion, enabled, skills: [], contributions: { scheduleRecipes: [recipe] } });
  const recipes: ReturnType<typeof bindScheduleRecipes> = bindScheduleRecipes({ proposals, now, defaultEngine: () => 'codex',
    hasTool: (_plugin, tool) => granted && tool === 'fixture.read',
    packages: { list: () => [plugin()], get: plugin, enabled: () => enabled, enablementRevision: () => revision, effectiveFile: async () => '' },
  });
  return { recipes, proposals, created,
    preview: () => recipes.preview({ recipeId: 'test-digest', values: {}, timeZone: 'UTC' }),
    toggle: (value: boolean) => { enabled = value; revision++; }, revoke: () => { granted = false; },
    bumpRecipe: () => { recipe = { ...recipe, version: recipe.version + 1 }; },
    bumpManifest: () => { manifestVersion = '1.0.1'; },
  };
}

test('disabled plugins are hidden by default with an opt-in UI reason and cannot preview', () => {
  const f = fixture();
  f.toggle(false);
  assert.deepEqual(f.recipes.list({ category: 'test' }), []);
  const [entry] = f.recipes.list({ category: 'test', includeDisabled: true });
  assert.ok(entry);
  assert.equal(entry.enabled, false);
  assert.deepEqual(entry.disabled, { reason: 'plugin', plugin: 'Fixture' });
  assert.throws(f.preview, /Turn on Fixture/);
});

for (const [name, change] of Object.entries({
  'recipe revision': (f: ReturnType<typeof fixture>) => f.bumpRecipe(),
  'manifest version': (f: ReturnType<typeof fixture>) => f.bumpManifest(),
  'plugin disabled': (f: ReturnType<typeof fixture>) => f.toggle(false),
  'plugin toggled back on': (f: ReturnType<typeof fixture>) => { f.toggle(false); f.toggle(true); },
  'required grant removed': (f: ReturnType<typeof fixture>) => f.revoke(),
})) test(`both confirmation paths refuse stale previews after ${name}`, () => {
  const f = fixture();
  const { previewId } = f.preview();
  change(f);
  assert.throws(() => f.recipes.confirm({ previewId }), /changed since the preview/);
  assert.throws(() => f.proposals.confirm({ id: previewId }), /changed since the preview/);
  assert.deepEqual(f.created, []);
});

test('confirmation consumes the preview and cannot override browser access', () => {
  const f = fixture();
  const { previewId, input } = f.preview();
  f.proposals.confirm({ id: previewId, browserAccess: 'full' });
  assert.deepEqual(f.created, [input]);
  assert.throws(() => f.recipes.confirm({ previewId }), /expired or was already reviewed/);
  assert.equal(f.created.length, 1);
});

test('dismiss removes the same pending recipe proposal', () => {
  const f = fixture();
  const { previewId } = f.preview();
  f.proposals.dismiss({ id: previewId });
  assert.throws(() => f.recipes.confirm({ previewId }), /expired or was already reviewed/);
  assert.deepEqual(f.created, []);
});
