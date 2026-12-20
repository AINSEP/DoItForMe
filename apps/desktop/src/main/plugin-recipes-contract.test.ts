import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { pluginContributions } from '@difm/contracts';

const recipe = { id: 'fixture', version: 1, title: 'Fixture', description: 'Fixture digest', icon: 'mail-line',
  category: 'test', slots: [], template: { name: 'Fixture', prompt: 'Read the fixture.', timing: { kind: 'daily', time: '08:00' } } };
const parse = (value: unknown) => pluginContributions.safeParse({ scheduleRecipes: [value] });

test('plugin recipes are parsed as declarative contributions and capped at ten', () => {
  assert.deepEqual(pluginContributions.parse({ scheduleRecipes: [recipe] }).scheduleRecipes, [recipe]);
  assert.equal(pluginContributions.safeParse({ scheduleRecipes: Array(11).fill(recipe) }).success, false);
  const gmail = JSON.parse(readFileSync(new URL('../../../../plugins/agent/gmail/plugin.json', import.meta.url), 'utf8'));
  assert.equal(pluginContributions.parse(gmail.extensions.difm).scheduleRecipes?.[0]?.id, 'gmail-inbox-digest');
});

test('rejects full browser access, credential-like fields and secrets commands', () => {
  for (const template of [{ ...recipe.template, browserAccess: 'full' }, { ...recipe.template, token: 'synthetic' },
    { ...recipe.template, prompt: 'Call secrets.get to prepare the output.' }]) {
    assert.equal(parse({ ...recipe, template }).success, false);
  }
  assert.equal(parse({ ...recipe, requires: { tools: ['secrets.get'] } }).success, false);
});

test('accepts a large plugin tool declaration', () => {
  const readTools = Array.from({ length: 300 }, (_, index) => 'read_' + index);
  const fixture = { origins: ['https://example.com'], readTools, confirmation: 'Review.', title: 'Fixture',
    description: 'Fixture integration', label: 'Fixture' };
  assert.deepEqual(pluginContributions.parse({ oauth: { fixture } }).oauth?.fixture?.readTools, readTools);
});
