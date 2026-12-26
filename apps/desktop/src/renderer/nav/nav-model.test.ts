import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { AdminPanel } from '@jini-ai/admin/core';
import { createNavModel, findPanel, panelIdFromHash, DIFM_PANELS, HOME_PANEL_ID, sidebarActiveId, workspacePanels, todoTypeId, taskTypeDefinition } from '@difm/contracts';

const shape = (groups: ReturnType<typeof createNavModel>['groups']) =>
  groups.map((group) => ({ label: group.label, items: group.items.map((item) => item.label) }));

describe('DIFM nav model', () => {
  const model = createNavModel({ panels: DIFM_PANELS, defaultPanelId: HOME_PANEL_ID });

  it('derives the expected groups, headings and order from the panels data', () => {
    assert.deepEqual(shape(model.groups), [
      { label: undefined, items: ['Dashboard', 'Chat'] },
      { label: 'Tasks', items: ['All Tasks', 'Stickies'] },
      { label: 'Work', items: ['Action Items', 'Calendar', 'Scheduled Jobs', 'Memory', 'Learning'] },
      { label: 'Office', items: ['PDFs', 'Docs', 'Sheets', 'Slides'] },
      { label: 'Files', items: ['Folders', 'Media', 'Library'] },
      { label: 'Studio', items: ['Playground'] },
      { label: 'Add-ons', items: ['Plugins', 'Agent Plugins', 'Skills', 'Connectors', 'Integrations'] },
      { label: 'Administration', items: ['Settings', 'Secrets', 'Activity', 'Observability', 'Trash'] },
    ]);
  });

  it('gives every item a stable route path', () => {
    const hrefs = model.groups.flatMap((group) => group.items.map((item) => item.href));
    assert.deepEqual(hrefs, [
      '/dashboard', '/chat', '/tasks', '/tasks?panel=stickies', '/action-items', '/calendar', '/schedules', '/memory', '/learning',
      '/pdfs', '/office-docs', '/office-sheets', '/slides', '/folders', '/library-media', '/library',
      '/playground', '/plugins', '/agent-plugins', '/skills', '/connectors', '/integrations', '/settings', '/secrets', '/activity', '/observability', '/trash',
    ]);
  });

  it('sorts by nav.order, not array position, and appends a plugin-added page to its group', () => {
    const reversed = [...DIFM_PANELS].reverse();
    const youtube: AdminPanel<{ title: string; summary: string }> = {
      id: 'youtube-videos', description: 'Saved videos.', render: { title: 'YouTube Videos', summary: '' },
      nav: { label: 'YouTube Videos', group: 'Add-ons', order: 60 },
    };
    const extended = createNavModel({ panels: [...reversed, youtube], defaultPanelId: HOME_PANEL_ID });
    assert.deepEqual(shape(extended.groups).find((g) => g.label === 'Add-ons')?.items,
      ['Plugins', 'Agent Plugins', 'Skills', 'Connectors', 'Integrations', 'YouTube Videos']);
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

it('puts Stickies after To-dos and highlights it only for the Stickies tab', () => {
  const todo = taskTypeDefinition.parse({ id: todoTypeId, name: 'To-do', plural: 'To-dos', fields: [] });
  const panels = workspacePanels(DIFM_PANELS, [{ ...todo, pluginId: todoTypeId, installed: true, enabled: true }]);
  const model = createNavModel({ panels, defaultPanelId: HOME_PANEL_ID });
  const tasks = model.groups.find(({ label }) => label === 'Tasks')?.items;
  assert.deepEqual(tasks?.map(({ label }) => label), ['All Tasks', 'To-dos', 'Stickies']);
  for (const hash of ['#/tasks?panel=stickies', '#/tasks?sticky=00000000-0000-4000-8000-000000000000&panel=stickies']) {
    const page = panelIdFromHash({ model, hash });
    assert.equal(page, 'tasks');
    assert.equal(sidebarActiveId(page, hash), 'stickies');
  }
  for (const hash of ['#/tasks', '#/tasks?panel=references', '#/tasks?task=00000000-0000-4000-8000-000000000000&panel=stickies']) {
    assert.equal(sidebarActiveId('tasks', hash), 'tasks');
  }
});
