import assert from 'node:assert/strict';
import { test } from 'node:test';
import { z } from 'zod';
import { defineCommand, type Caller } from '@difm/commands';

test('a generated example is built and validated once, however often the catalog reads it', () => {
  let passes = 0;
  const input = z.strictObject({ title: z.string().min(1).refine(() => ++passes > 0) });
  const { info } = defineCommand<Caller>()({ id: 'sample.create', description: 'Sample.', risk: 'read',
    input, output: z.void(), outputSchema: {}, apply: () => {} });
  const first = info.example;
  const once = passes;
  assert.ok(once > 0);
  assert.deepEqual(info.example, first);
  assert.equal(passes, once);
});
