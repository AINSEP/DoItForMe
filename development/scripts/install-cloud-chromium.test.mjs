import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const installer = fileURLToPath(new URL('../../scripts/install-cloud-chromium.sh', import.meta.url));

function fixture(t) {
  const dir = mkdtempSync(path.join(tmpdir(), 'difm-cloud-chromium-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const executable = (name, body) => {
    const file = path.join(dir, name);
    writeFileSync(file, '#!/bin/bash\n' + body + '\n', { mode: 0o700 });
    return file;
  };
  const distro = executable('chromium', 'exit 0');
  const bundled = executable('bundled-chromium', 'exit 0');
  executable('node', `
if [[ "$1" == --input-type=module ]]; then
  [[ -n "$TEST_BUNDLE" ]] || exit 1
  printf '%s\\n' "$TEST_BUNDLE"
else
  printf '%s\\n' install >> "$TEST_INSTALL_LOG"
  exit 1
fi`);
  const log = path.join(dir, 'install.log');
  writeFileSync(log, '');
  const env = { ...process.env, XDG_CACHE_HOME: dir, PATH: dir + path.delimiter + process.env.PATH, TEST_INSTALL_LOG: log };
  return { distro, bundled, log, env };
}

test('the installer uses an existing Playwright Chromium without downloading', (t) => {
  const { bundled, log, env } = fixture(t);
  const output = execFileSync('bash', [installer], { encoding: 'utf8', env: { ...env, TEST_BUNDLE: bundled } });
  assert.equal(output.trim(), bundled);
  assert.equal(readFileSync(log, 'utf8'), '');
});

test('a failed Playwright download falls back to distro Chromium and caches it', (t) => {
  const { distro, log, env } = fixture(t);
  const run = (args) => execFileSync('bash', args, { encoding: 'utf8', env: { ...env, TEST_BUNDLE: '' } }).trim();
  assert.equal(run([installer]), distro);
  assert.equal(run(['-c', 'source "$1" >/dev/null && printenv DIFM_CHROMIUM_PATH', 'bash', installer]), distro);
  assert.equal(readFileSync(log, 'utf8'), 'install\n');
});
