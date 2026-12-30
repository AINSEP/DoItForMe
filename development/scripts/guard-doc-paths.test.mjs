import assert from 'node:assert/strict';
import { test } from 'node:test';
import { citedPaths, missingDocPaths } from './lib/guard-doc-paths.mjs';

const fence = '```';

test('citedPaths reads links and path-shaped inline code, not fences, URLs or export names', () => {
  const text = [
    'See [the plan](../docs/plan.md#goals) and [the site](https://example.com/a/b) and `src/app.ts:12`.',
    'Not paths: `@scope/name other`, `src/*.ts`, `<app>/data`, `./tools`, `pnpm`, `[x](made-up.md)`.',
    fence, 'src/inside-fence.ts `src/also-fenced.ts`', fence,
  ].join('\n');
  assert.deepEqual(citedPaths(text).map(({ target, line }) => [target, line]),
    [['../docs/plan.md#goals', 1], ['src/app.ts:12', 1]]);
});

test('missingDocPaths resolves from the repo root and from the doc folder', () => {
  const files = ['apps/demo/README.md', 'apps/demo/src/app.ts', 'docs/plan.md'];
  const text = [
    '`apps/demo/src` `src/app.ts:3` [plan](../../docs/plan.md) `other-repo/src/a.ts` `apps/demo/dist/main`',
    '`src/gone.ts` [gone](gone.md) `apps/gone/`',
  ].join('\n');
  assert.deepEqual(missingDocPaths([{ file: 'apps/demo/README.md', text }], files), [
    '  apps/demo/README.md:2 cites a missing path: gone.md',
    '  apps/demo/README.md:2 cites a missing path: src/gone.ts',
    '  apps/demo/README.md:2 cites a missing path: apps/gone/',
  ]);
});
