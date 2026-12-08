import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { AdminPanel } from '@jini-ai/admin/core';
import { createNavModel, findPanel, panelIdFromHash } from './nav-model.ts';
import { DIFM_PANELS, HOME_PANEL_ID } from './panels.ts';

const shape = (groups: ReturnType<typeof createNavModel>['groups']) =>
  groups.map((group) => ({ label: group.label, items: group.items.map((item) => item.label) }));

describe('DIFM nav model', () => {
  const model = createNavModel({ panels: DIFM_PANELS, defaultPanelId: HOME_PANEL_ID });

  it('derives the expected groups, headings and order from the panels data', () => {
    assert.deepEqual(shape(model.groups), [
      { label: undefined, items: ['Dashboard', 'Chat'] },
      { label: 'Work', items: ['Inbox', 'Action Items', 'Calendar', 'Schedules', 'Memory'] },
      { label: 'Office', items: ['PDFs', 'Docs', 'Sheets', 'Slides'] },
      { label: 'Tasks', items: ['All Tasks'] },
      { label: 'Files', items: ['Folders', 'Media', 'Library'] },
      { label: 'Studio', items: ['Design', 'Playground'] },
      { label: 'Add-ons', items: ['Plugins', 'Agent Plugins', 'Skills', 'Integrations'] },
      { label: 'Administration', items: ['Settings', 'Secrets', 'Activity', 'Trash'] },
    ]);
  });

  it('gives every item a stable route path from its panel id', () => {
    const hrefs = model.groups.flatMap((group) => group.items.map((item) => item.href));
    assert.deepEqual(hrefs, [
      '/dashboard', '/chat', '/work-inbox', '/action-items', '/calendar', '/schedules', '/memory',
      '/pdfs', '/office-docs', '/office-sheets', '/slides', '/tasks', '/folders', '/library-media', '/library',
      '/design', '/playground', '/plugins', '/agent-plugins', '/skills', '/integrations', '/settings', '/secrets', '/activity', '/trash',
    ]);
  });

  it('sorts by nav.order, not array position, and appends a plugin-added page to its group', () => {
    const reversed = [...DIFM_PANELS].reverse();
    const youtube: AdminPanel<{ title: string; summary: string }> = {
      id: 'youtube-videos', description: 'Saved videos.', render: { title: 'YouTube Videos', summary: '' },
      nav: { label: 'YouTube Videos', group: 'Add-ons', order: 50 },
    };
    const extended = createNavModel({ panels: [...reversed, youtube], defaultPanelId: HOME_PANEL_ID });
    assert.deepEqual(shape(extended.groups).find((g) => g.label === 'Add-ons')?.items,
      ['Plugins', 'Agent Plugins', 'Skills', 'Integrations', 'YouTube Videos']);
    assert.equal(extended.groups[0]?.label, undefined, 'the ungrouped top row stays first');
  });

  it('resolves hash routes, falling back to the home page', () => {
    assert.equal(panelIdFromHash({ model, hash: '#/skills' }), 'skills');
    assert.equal(panelIdFromHash({ model, hash: '#/settings/agents' }), 'settings');
    assert.equal(panelIdFromHash({ model, hash: '' }), HOME_PANEL_ID);
    assert.equal(panelIdFromHash({ model, hash: '#/nope' }), HOME_PANEL_ID);
    assert.equal(findPanel({ model, id: 'nope' }).id, HOME_PANEL_ID);
  });

  it('rejects a default panel that does not exist', () => {
    assert.throws(() => createNavModel({ panels: DIFM_PANELS, defaultPanelId: 'missing' }), /not in the panel list/);
  });
});
