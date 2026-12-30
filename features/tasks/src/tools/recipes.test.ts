import test from 'node:test';
import assert from 'node:assert/strict';
import { registerRecipeCatalog } from './recipes.ts';
import type { TaskCommandSink } from './shared.ts';

// Same inputs as the authored examples in apps/desktop/src/main/commands/command-examples.ts. A feature test can't import app code.
const examples: Record<string, unknown> = {
  'schedule.recipes': {},
  'schedule.previewRecipe': { recipeId: 'top-stories', values: { site: 'https://news.example.com', count: 3, repeat: 'once', date: '2026-12-10', time: '12:00' } },
  'schedule.createFromRecipe': { previewId: '00000000-0000-4000-8000-000000000001' },
};

test('recipe commands parse authored inputs and use the intended approval risks', () => {
  const risks = new Map<string, string>();
  const registry: TaskCommandSink = { register: (command) => {
    const { id } = command.info;
    const request = examples[id];
    assert.ok(request, id);
    risks.set(id, command.prepare(request, { actor: 'agent', origin: 'ai-run', scope: 'test', turn: 'test' }).risk);
  } };
  registerRecipeCatalog(registry, { recipes: {
    list: () => [], preview: () => { throw new Error('not invoked'); }, read: () => { throw new Error('not invoked'); },
    confirm: () => {}, validate: () => {},
  } });
  assert.deepEqual([...risks], [['schedule.recipes', 'read'], ['schedule.previewRecipe', 'local-reversible'], ['schedule.createFromRecipe', 'local-reversible']]);
});
