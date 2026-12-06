import { z } from 'zod';
import { assistantMove } from '../../features/command-gate/contracts/index.ts';
import type { DifmPanel } from '../../renderer/nav/panels.ts';
import { emptyInput, registerAction } from './actions.ts';
import type { DesktopCommands } from './service.ts';

export function registerNavigation({ commands, panels }: { commands: DesktopCommands; panels: () => readonly DifmPanel[] }) {
  const { registry } = commands;
  registerAction(registry, {
    id: 'navigation.list', description: 'List the available Do It For Me pages and their page IDs.', input: emptyInput, risk: 'read',
    apply: () => panels().map(({ id, nav, description }) => ({ id, label: nav?.label, section: nav?.group, description })),
  });
  registerAction(registry, {
    id: 'navigation.open', description: 'Open a Do It For Me page by its exact ID from navigation.list. For full plugin pages find the page ID and grant status via template.search.', risk: 'local-reversible',
    input: z.strictObject({ page: z.string().min(1).max(200) }),
    apply: ({ page }) => {
      if (!panels().some(({ id }) => id === page)) throw new Error('That page ID is not currently available. Use navigation.list for exact IDs, or template.search to check a plugin page’s grant.');
      return commands.navigate({ page });
    },
  });
  for (const direction of ['back', 'forward'] as const) {
    registerAction(registry, { id: 'navigation.' + direction, description: `Go ${direction} in the app page history. Use get_page_context to check whether that direction is available.`,
      input: emptyInput, risk: 'local-reversible', apply: () => commands.stepHistory(direction) });
  }
  for (const type of ['open', 'close', 'toggle'] as const) {
    registerAction(registry, { id: 'assistant.' + type, description: type + ' the docked assistant on the workspace page.',
      input: emptyInput, risk: 'local-reversible', apply: () => commands.setAssistant({ type }, { inCurrentTab: true }) });
  }
  registerAction(registry, { id: 'assistant.move', description: 'Move the assistant launcher to a remembered corner.',
    input: assistantMove, risk: 'local-reversible', apply: ({ corner }) => commands.setAssistant({ type: 'move', corner }, { inCurrentTab: true }) });
}
