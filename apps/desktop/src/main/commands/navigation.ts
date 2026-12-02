import { z } from 'zod';
import { assistantCorner } from '../../contracts/assistant-context.ts';
import { customPanel, viewsPanel } from '../../renderer/views/routes.ts';
import { DIFM_PANELS, taskTypePanels } from '../../renderer/nav/panels.ts';
import type { TaskService } from '../tasks/service.ts';
import { emptyInput, registerAction } from './actions.ts';
import type { DesktopCommands } from './service.ts';

export function registerNavigation({ commands, tasks }: { commands: DesktopCommands; tasks: TaskService }) {
  const { registry } = commands;
  const panels = () => [...DIFM_PANELS, viewsPanel, customPanel, ...taskTypePanels({ types: tasks.types.list() })];
  registerAction(registry, {
    id: 'navigation.list', description: 'List the available Do It For Me pages and their page IDs.', input: emptyInput, risk: 'read',
    apply: () => panels().map(({ id, nav, description }) => ({ id, label: nav?.label, description })),
  });
  registerAction(registry, {
    id: 'navigation.open', description: 'Open a Do It For Me page by its ID, such as office-sheets, office-docs, custom, or settings.', risk: 'local-reversible',
    input: z.strictObject({ page: z.string().min(1).max(100) }),
    apply: ({ page }) => {
      if (!panels().some(({ id }) => id === page)) throw new Error('This page is unavailable.');
      return commands.navigate({ page });
    },
  });
  for (const type of ['open', 'close'] as const) {
    registerAction(registry, { id: 'assistant.' + type, description: type + ' the docked assistant on the workspace page.',
      input: emptyInput, risk: 'local-reversible', apply: () => commands.setAssistant({ type }) });
  }
  registerAction(registry, { id: 'assistant.move', description: 'Move the assistant launcher to a remembered corner.',
    input: z.strictObject({ corner: assistantCorner }), risk: 'local-reversible', apply: ({ corner }) => commands.setAssistant({ type: 'move', corner }) });
}
