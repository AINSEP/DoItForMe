import assert from 'node:assert/strict';
import { test } from 'node:test';
import { pluginTarget, resolvePluginId } from '@difm/contracts';

const installed = [{ id: 'agenda', name: 'Agenda' }, { id: 'notes', name: 'Notes' }];

test('plugin selectors accept pluginId as well as id and display name', () => {
  assert.equal(resolvePluginId(pluginTarget.parse({ pluginId: 'agenda' }), installed), 'agenda');
  assert.equal(resolvePluginId(pluginTarget.parse({ id: 'agenda', pluginId: 'agenda' }), installed), 'agenda');
  assert.equal(resolvePluginId(pluginTarget.parse({ id: 'agenda' }), installed), 'agenda');
  assert.equal(resolvePluginId(pluginTarget.parse({ name: 'Agenda' }), installed), 'agenda');
});

test('plugin selectors reject conflicting IDs before selecting a plugin', () => {
  assert.throws(() => resolvePluginId(pluginTarget.parse({ id: 'agenda', pluginId: 'notes' }), installed),
    /id and pluginId must match/u);
});
