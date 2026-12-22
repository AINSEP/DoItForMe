import { chatMayMovePage, offScreenChatMessage } from '@difm/contracts';
import { chatRun, command, jsonOutput } from './scoped.js';
import { ToolInputError } from '@jini-ai/core';
import { z } from 'zod';
import { sectionsFor } from '@difm/contracts';
import type { ChatContextSlot, ChatScopeReader, CommandRunContext } from '@difm/contracts';

export type WorkspaceScope = ChatScopeReader<ChatContextSlot & Pick<CommandRunContext, 'scheduled' | 'channelMessage' | 'pageControl'>>;
const selection = z.strictObject({ section: z.string().min(1).max(24).optional() });

export function buildWorkspaceSectionTool(scopeOf: WorkspaceScope) {
  return command({
    id: 'navigation.selectSection', input: selection, risk: 'local-reversible', output: jsonOutput,
    description: 'List or switch tabs (sections) on the workspace page that was open at the start of this chat turn.\nUse when: checking which tabs exist on the current workspace page (omit `section`) or switching to a specific tab on that page.\nDon\'t use when: opening a specific file/folder (use files.open), opening a PDF (use pdf.open), or switching tabs inside the PDF Viewer bottom sheet (use pdf.set_view).\nArguments: optional `section` string (1–24 chars) naming a tab supported by the current workspace page; omit to list available tabs.\nReturns: `{ current, sections }` when `section` is omitted, or `{ requested }` when switching tabs.\nSide effects: switches the workspace page tab in the UI if the user is still on that page (if the user navigated away, their new location stays unchanged); does not modify saved data.\nFails when: ToolInputError if no workspace page is open, a record view (`recordId`) is open, or `section` is not a valid tab on the current page; CommandRefusal(\'INPUT\') if outside a chat run or invalid schema; CommandRefusal(\'BUSY\') during undo.\nKeywords: switch workspace tab, select page section, list page tabs. Example requests: "switch to the Drafts tab on this page"; "what tabs are available on the current workspace page?".',
    apply: async ({ section }, caller) => {
      const { runId, signal } = chatRun(caller);
      const scope = scopeOf({ runId });
      const { workspace, selectWorkspaceSection } = scope ?? {};
      if (!workspace || workspace.recordId || !selectWorkspaceSection) throw new ToolInputError({ message: 'Open the workspace page to switch its tabs.' });
      const sections = sectionsFor(workspace.page);
      if (!section) return { current: workspace.section, sections };
      if (!sections.includes(section)) throw new ToolInputError({ message: 'Choose a tab on the current workspace page.' });
      signal.throwIfAborted();
      if (!await chatMayMovePage(scope, signal)) throw new ToolInputError({ message: offScreenChatMessage });
      selectWorkspaceSection(section);
      return { requested: section };
    },
  });
}
