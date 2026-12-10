import test from 'node:test';
import assert from 'node:assert/strict';
import { authoredCommandExamples } from '../../../../apps/desktop/src/main/commands/command-examples.ts';
import { registerRecipeCatalog } from './recipes.ts';
import type { TaskCommandSink } from './shared.ts';

test('recipe commands parse authored inputs and use the intended approval risks', () => {
  const risks = new Map<string, string>();
  const registry: TaskCommandSink = { register: (command) => {
    const { id } = command.info;
    const request = authoredCommandExamples[id];
    assert.ok(request, id);
    risks.set(id, command.prepare(request, { actor: 'agent', origin: 'ai-run', scope: 'test', turn: 'test' }).risk);
  } };
  registerRecipeCatalog(registry, { recipes: {
    list: () => [], preview: () => { throw new Error('not invoked'); }, read: () => { throw new Error('not invoked'); },
    confirm: () => {}, validate: () => {},
  } });
  assert.deepEqual([...risks], [['schedule.recipes', 'read'], ['schedule.previewRecipe', 'local-reversible'], ['schedule.createFromRecipe', 'external']]);
});
