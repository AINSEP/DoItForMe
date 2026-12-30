import assert from 'node:assert/strict';
import { test } from 'node:test';
import { desktopToolsForRun } from './memory-run.ts';

test('every tool-capable profile sees the same registered application tools', () => {
  const toolIds = ['search_tools', 'assistant_render_ui', 'sample_plugin_lookup'];
  for (const profile of ['full', 'phone', 'skills', 'memory'] as const) {
    assert.deepEqual(desktopToolsForRun({ profile, toolIds }), toolIds, profile);
  }
});
