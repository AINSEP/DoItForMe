import assert from 'node:assert/strict';
import { createFixture } from './fixture.mjs';
import { coverageTests } from './record.mjs';

const evidence = process.env.DIFM_COVERAGE_EVIDENCE;
const test = coverageTests(evidence);
const name = 'Fixture rose';
const color = '#c4356a';

const invoke = (call, action, input = {}) => call('execute_delegated_tool', {
  toolId: 'appearance.' + action, input,
});

test('Appearance imports, switches, exports and removes a theme with chat approval', [
  'appearance.export', 'appearance.get', 'appearance.import', 'appearance.remove', 'appearance.set',
], async () => {
  const fixture = await createFixture(evidence, 'appearance');
  try {
    const { base, custom } = await fixture.turn(async ({ call }) => {
      const initial = await invoke(call, 'get');
      const base = initial.themes.find(({ id }) => id === initial.theme);
      assert.ok(base?.builtIn);
      const imported = await invoke(call, 'import', { name, css: `:root { --primary: ${color}; }` });
      const custom = imported.themes.find(({ name: label }) => label === name);
      assert.ok(custom);
      assert.equal(custom.builtIn, false);
      assert.equal(imported.theme, custom.id);
      assert.equal((await invoke(call, 'set', { theme: base.id })).theme, base.id);
      const switched = await invoke(call, 'set', { theme: custom.id, mode: 'dark' });
      assert.deepEqual([switched.theme, switched.mode], [custom.id, 'dark']);
      const exported = await invoke(call, 'export');
      assert.equal(exported.manifest.name, name);
      assert.ok(exported.css.includes(color), 'the portable export includes the imported token');
      assert.deepEqual(exported.fonts, {});
      return { base, custom };
    });

    await fixture.turn(async ({ call, approve }) => {
      const active = await invoke(call, 'get');
      assert.deepEqual([active.theme, active.mode], [custom.id, 'dark']);
      assert.ok(active.imported.some(({ id }) => id === custom.id));
      const [removed] = await Promise.all([
        invoke(call, 'remove', { id: custom.id }),
        approve(['Remove theme', custom.id]),
      ]);
      assert.equal(removed.theme, base.id);
      const current = await invoke(call, 'get');
      assert.equal(current.theme, base.id);
      assert.equal(current.themes.some(({ id }) => id === custom.id), false);
      assert.equal(current.imported.some(({ id }) => id === custom.id), false);
    });
  } finally {
    await fixture.close();
  }
});
