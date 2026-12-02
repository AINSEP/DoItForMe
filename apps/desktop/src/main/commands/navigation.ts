import { z } from 'zod';
import { DIFM_PANELS, taskTypePanels } from '../../renderer/nav/panels.ts';
import type { TaskService } from '../tasks/service.ts';
import { emptyInput, registerAction } from './actions.ts';
import type { DesktopCommands } from './service.ts';

export function registerNavigation({ commands, tasks }: { commands: DesktopCommands; tasks: TaskService }) {
  const { registry } = commands;
  const panels = () => [...DIFM_PANELS, ...taskTypePanels({ types: tasks.types.list() })];
  registerAction(registry, {
    id: 'navigation.list', description: 'List the available Do It For Me pages and their page IDs.', input: emptyInput, risk: 'read',
    apply: () => [...panels().map(({ id, nav, description }) => ({ id, label: nav?.label, description })),
      { id: 'views', label: 'Views', description: 'Open and edit saved views.' }],
  });
  registerAction(registry, {
    id: 'navigation.open', description: 'Open a Do It For Me page by its ID, such as sheets, settings, or notes.', risk: 'local-reversible',
    input: z.strictObject({ page: z.string().min(1).max(100) }),
    apply: ({ page }) => {
      if (page !== 'views' && !panels().some(({ id }) => id === page)) throw new Error('This page is unavailable.');
      return commands.navigate({ page });
    },
  });
}
