import { ok, strictEqual } from 'node:assert';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { test } from 'node:test';

const workspace = resolve(import.meta.dirname, '../../../..');
const core = '@jini-ai/core';

function coreVersion(directory: string) {
  const manifest = JSON.parse(readFileSync(resolve(workspace, directory, 'package.json'), 'utf8')) as {
    dependencies: Record<string, string>;
  };
  return manifest.dependencies[core];
}

const desktopCoreVersion = coreVersion('apps/desktop');
ok(desktopCoreVersion, 'The desktop must declare its Jini core version');

for (const packageName of ['commands', 'editor']) {
  test(`@difm/${packageName} uses the workspace Jini core version`, () => {
    strictEqual(coreVersion(`packages/${packageName}`), desktopCoreVersion);
  });
}
