import assert from 'node:assert/strict';
import { test } from 'node:test';
import { legacySettingsRoute, readWorkspaceContext, sectionsFor } from './workspace-context.ts';

test('retired Settings links redirect without advertising either tab to the assistant', () => {
  assert.equal(legacySettingsRoute('#/settings?tab=memory'), '#/memory');
  const target = legacySettingsRoute('#/settings?x=1&tab=instructions');
  assert.equal(readWorkspaceContext(target!)?.section, sectionsFor('settings')[0]);
  assert.equal(legacySettingsRoute('#/settings?tab=privacy'), undefined);
  assert.equal(legacySettingsRoute('#/other?tab=memory'), undefined);
  assert.ok(!sectionsFor('settings').some((id) => ['instructions', 'memory'].includes(id)));
});
