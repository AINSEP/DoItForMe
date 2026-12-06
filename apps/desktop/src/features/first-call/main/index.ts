import { z } from 'zod';
import type { PageContextSnapshot } from '../contracts/index.ts';
import type { AssistantContext } from '../../../contracts/assistant-context.ts';
import type { WorkspaceContext } from '../../../contracts/workspace-context.ts';

type PageContextPorts = {
  read?: (signal?: AbortSignal) => Promise<PageContextSnapshot | undefined>;
  workspace?: WorkspaceContext;
  assistant?: AssistantContext;
};

function workspaceResult({ assistant, workspace, selection, ...page }: Omit<PageContextSnapshot, 'previousWorkspace'>) {
  const object = assistant?.object ?? null;
  const signingHandoff = workspace?.page === 'pdfs' && workspace.recordId ? {
    command: 'pdf.start_signing', input: { id: workspace.recordId }, humanStep: 'adopt-signature',
  } : undefined;
  return { ...page, workspace: workspace ?? null, selection: selection ?? object, assistant: object,
    ...(signingHandoff ? { signingHandoff } : {}) };
}

function liveResult({ previousWorkspace, ...page }: PageContextSnapshot) {
  return { ...workspaceResult(page), live: true,
    ...(previousWorkspace ? { previousWorkspace: workspaceResult(previousWorkspace) } : {}),
    ...(page.workspace?.page === 'chat' && !previousWorkspace ? { message: 'The user is on Chat. No previous workspace page is available in this window.' } : {}),
  };
}

function turnStartResult({ assistant, workspace }: PageContextPorts) {
  const path = assistant?.page || workspace?.page || 'chat';
  const tab = workspace?.section ?? null;
  const route = ['#/' + path, tab && 'tab=' + tab].filter(Boolean).join('?');
  return { ...liveResult({ route, tab, workspace: workspace ?? (path === 'chat' ? { page: 'chat' } : undefined), assistant, visibleEntities: [] }), live: false };
}

export function pageContextCommand<Scope>(readPorts: (scope: Scope | undefined) => PageContextPorts | undefined) {
  return {
    id: 'get_page_context',
    description: 'Read the current workspace route, tab, selection, and visible entities with IDs and revisions. Live context includes pageHistory (canGoBack and canGoForward), the assistant dock state, and the effective navigation layout and folder tree width where applicable. On Chat, previousWorkspace is the last workspace page visited in this window, if known. Describe it as the previous page. Call when the user says “this file”, “current page” or “selected slide”, and after navigating. The open file is available for this run. Other PDF and Library references follow chat visibility.',
    input: z.strictObject({}),
    example: {},
    risk: 'read' as const,
    apply: async (_: unknown, caller: { chatScope?: Scope; signal?: AbortSignal }) => {
      const ports = readPorts(caller.chatScope);
      if (!ports) throw new Error('Page context requires an active desktop chat.');
      const context = await ports.read?.(caller.signal);
      caller.signal?.throwIfAborted();
      return context ? liveResult(context) : turnStartResult(ports);
    },
  };
}
