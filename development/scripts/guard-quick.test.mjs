import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { root } from '../../scripts/changed-files.mjs';
import { quickFindings } from './lib/guard-quick.mjs';
import { git } from './lib/guard-source.mjs';
import { scanWhy } from './lib/guard-why.mjs';

test('quick checks cover changed renderer files and ignore adjacent violations', async (t) => {
  const dir = mkdtempSync(path.join(root, 'apps/desktop/src/renderer/guard-fixture-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const source = `import './missing-module.ts';
    export function SampleDialog() {
      const t = useSample();
      return <dialog>{t('Uncatalogued fixture title')}</dialog>;
    }`;
  for (const file of ['Changed.tsx', 'Untouched.tsx']) writeFileSync(path.join(dir, file), source);
  const changed = path.relative(root, path.join(dir, 'Changed.tsx')).split(path.sep).join('/');
  const rows = await quickFindings(root, 'HEAD', [changed]);
  assert.deepEqual(new Set(rows.map(({ file }) => file)), new Set([changed]));
  assert.deepEqual(new Set(rows.map(({ rule }) => rule)), new Set([
    'boundary/unresolved-import', 'hooks/not-injected', 'i18n/missing-key', 'lint/difm/dialog-close',
  ]));
});

test('rationale checks read unstaged edits and recognize moves to untracked files', (t) => {
  const repo = mkdtempSync(path.join(tmpdir(), 'guard-why-'));
  t.after(() => rmSync(repo, { recursive: true, force: true }));
  git(repo, ['init', '--quiet']);
  mkdirSync(path.join(repo, 'scripts'));
  const file = 'scripts/sample.mjs';
  const moved = 'scripts/moved.mjs';
  const reason = '// Keep the original order so concurrent updates cannot overwrite the latest edit.\n';
  const body = 'export const value = 1;\n';
  writeFileSync(path.join(repo, file), reason + body);
  git(repo, ['add', file]);
  git(repo, ['-c', 'user.name=Guard fixture', '-c', 'user.email=guard@example.invalid', 'commit', '--quiet', '--no-gpg-sign', '-m', 'rationale fixture']);
  const base = git(repo, ['rev-parse', 'HEAD']).trim();
  writeFileSync(path.join(repo, file), body);
  assert.deepEqual(scanWhy(repo, base, [file]).map(({ rule }) => rule), ['why/lost-rationale']);
  writeFileSync(path.join(repo, moved), reason + body);
  assert.deepEqual(scanWhy(repo, base, [file, moved]), []);
});
