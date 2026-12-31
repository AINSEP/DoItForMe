import assert from 'node:assert/strict';
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { copyThemes } from '../../scripts/copy-themes.ts';
import { devGeneration, devPlist } from '../../scripts/dev-app.ts';

const desktop = path.resolve(import.meta.dirname, '../..');

test('copying the themes keeps the compiled registry beside them', (t) => {
  const root = mkdtempSync(path.join(tmpdir(), 'difm-themes-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const file = (...parts: string[]) => path.join(root, ...parts);
  mkdirSync(file('src', 'themes', 'difm'), { recursive: true });
  for (const name of ['manifest.json', 'theme.css']) writeFileSync(file('src', 'themes', 'difm', name), name);
  mkdirSync(file('dist', 'themes'), { recursive: true });
  writeFileSync(file('dist', 'themes', 'registry.js'), 'compiled');

  copyThemes(root);

  assert.ok(existsSync(file('dist', 'themes', 'registry.js')));
  assert.ok(existsSync(file('dist', 'themes', 'difm', 'manifest.json')));
  assert.ok(existsSync(file('dist', 'themes', 'difm', 'theme.css')));
});

test('the dev app carries the voice permission wording, and new wording makes a new bundle', () => {
  const info = devPlist(desktop);
  assert.ok(info['NSMicrophoneUsageDescription']);
  assert.ok(info['NSSpeechRecognitionUsageDescription']);
  const icon = Buffer.from('icon');
  const name = (value: Record<string, string>) => devGeneration({ version: '1', icon, info: value });
  assert.notEqual(name(info), name({ ...info, NSMicrophoneUsageDescription: 'changed' }));
});
