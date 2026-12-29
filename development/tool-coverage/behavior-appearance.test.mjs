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

/** The smallest WOFF2 envelope Jini accepts; reading it back never decodes the glyphs. */
function woff2() {
  const font = Buffer.alloc(64);
  font.write('wOF2');
  font.writeUInt32BE(font.length, 8);
  font.writeUInt16BE(1, 12); // one table
  font.writeUInt32BE(100, 16); // unpacked size
  font.writeUInt32BE(8, 20); // packed size
  return font.toString('base64');
}
// Two different one-pixel pictures, so a swapped light and dark mapping cannot pass.
const day = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==';
const night = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=';
// A package is a whole look, not a layer: every required token, and a dark block of its own.
const packageCss = `:root { --font-ui: sans-serif; --bg: #ffffff; --surface: #f4f4f4; --fg: #111111; --muted: #555555;
  --border: #cccccc; --primary: ${color}; --primary-ink: #ffffff; --highlight: #fde68a; --highlight-ink: #111111; }
:root[data-color-scheme="dark"] { --bg: #111111; --fg: #ffffff; }`;

test('Appearance reads back the fonts and pictures of an imported theme package', [
  'appearance.assets',
], async () => {
  const fixture = await createFixture(evidence, 'appearance-assets');
  try {
    await fixture.turn(async ({ call }) => {
      const data = woff2();
      const imported = await invoke(call, 'import', { package: {
        manifest: {
          name: 'Fixture picture theme',
          fonts: [{ family: 'Fixture Sans', file: 'fonts/fixture.woff2', weight: '400', style: 'normal' }],
          backdrop: { light: 'images/day.png', dark: 'images/night.png' },
        },
        css: packageCss,
        fonts: { 'fonts/fixture.woff2': data },
        images: { 'images/day.png': day, 'images/night.png': night },
      } });
      assert.deepEqual(await invoke(call, 'assets', { id: imported.theme }), {
        fonts: [{ family: 'Fixture Sans', style: 'normal', weight: '400', data }],
        backdrop: { light: `data:image/png;base64,${day}`, dark: `data:image/png;base64,${night}` },
      });
      await assert.rejects(invoke(call, 'assets', { id: 'custom-0000' }), /That theme was removed/u);
    });
  } finally {
    await fixture.close();
  }
});
