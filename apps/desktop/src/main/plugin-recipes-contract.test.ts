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

test('a manifest with a large tool list parses', () => {
  const names = Array.from({ length: 300 }, (_, index) => `tool_${index}`);
  const oauth = { fixture: { origins: ['https://example.com'], readTools: names, confirmation: 'Review the request.',
    title: 'Connect fixture', description: 'Fixture sign-in.', label: 'Fixture' } };
  assert.equal(pluginContributions.safeParse({ oauth }).success, true);
  const postWrite = { tool: 'fixture_write', label: 'Write fixture', settingsFile: 'skills/fixture/write.md',
    commands: { fixture_write: names.slice(0, 20) }, nativeTools: { fixture_write: names.slice(0, 20) } };
  assert.equal(pluginContributions.safeParse({ postWrite }).success, true);
});
