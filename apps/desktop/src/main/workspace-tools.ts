import { chatRun, command, jsonOutput } from './commands/scoped.ts';
import { ToolInputError } from '@jini-ai/core';
import { z } from 'zod';
import { sectionsFor } from '../contracts/workspace-context.ts';
import type { DesktopRunScope } from './desktop-agent-turn-policy.ts';

export type WorkspaceScope = (input: { runId: string }) => DesktopRunScope | null;
const selection = z.strictObject({ section: z.string().min(1).max(24).optional() });

export function buildWorkspaceSectionTool(scopeOf: WorkspaceScope) {
  return command({
    id: 'navigation.selectSection', input: selection, risk: 'local-reversible', output: jsonOutput,
    description: 'Switch tabs on the workspace page open at the start of this chat turn. Omit section to list the supported tabs. If the user has moved, their new location stays as it is.',
    apply: ({ section }, caller) => {
      const { runId, signal } = chatRun(caller);
      const { workspace, selectWorkspaceSection } = scopeOf({ runId }) ?? {};
      if (!workspace || workspace.recordId || !selectWorkspaceSection) throw new ToolInputError({ message: 'Open the workspace page to switch its tabs.' });
      const sections = sectionsFor(workspace.page);
      if (!section) return { current: workspace.section, sections };
      if (!sections.includes(section)) throw new ToolInputError({ message: 'Choose a tab on the current workspace page.' });
      signal.throwIfAborted();
      selectWorkspaceSection(section);
      return { requested: section };
    },
  });
}
