import { readWorkspaceContext, type ChatScopeReader } from '@difm/contracts';
import { ToolInputError } from '@jini-ai/core';
import { type DesktopRunScope, updateRunWorkspace } from '../../desktop-agent-turn-policy.ts';
import type { DesktopLibrary } from './library-resources.ts';
import { visibleItem } from '@difm/library-media/tools';
import { workspaceFileGrants } from '../../workspace-files.ts';
import { buildViewTools } from '@difm/views-design/tools';
import type { buildEmbeddedTools } from '../../views/embedded-tools.ts';

type ScopeOf = ChatScopeReader<DesktopRunScope>;
export type ChatPages = Pick<Parameters<typeof buildViewTools>[0], 'store' | 'catalog' | 'templates' | 'records' | 'report'> &
  Pick<Parameters<typeof buildEmbeddedTools>[0], 'editors' | 'officeSession'> & { openPage: (route: string) => unknown };

function openWorkspaceTarget(scope: DesktopRunScope | null, route: string, fallback: ChatPages['openPage']) {
  if (!scope?.openPage) return fallback(route);
  updateRunWorkspace(scope, readWorkspaceContext(route));
  scope.openPage(route.replace(/^#\//u, ''));
}

export function bindChatPages({ scopeOf, library, views }: { scopeOf: ScopeOf; library: DesktopLibrary; views: ChatPages }) {
  // The run scope is a snapshot from turn start, so an item opened mid-run is kept here too.
  const openedOffice = new Map<string, string>();
  const scopeForRun = (runId: string) => {
    const scope = scopeOf({ runId });
    if (!scope) { openedOffice.delete(runId); return; }
    const opened = openedOffice.get(runId);
    return opened && opened !== scope.activeOfficeId ? { ...scope, activeOfficeId: opened } : scope;
  };
  const chatForRun = (runId: string) => scopeForRun(runId)?.libraryChatId;
  const visible = (runId: string, reference: string) => {
    const scope = scopeForRun(runId);
    if (!scope?.libraryChatId) return;
    try { return visibleItem({ library: library.library, chatId: scope.libraryChatId, reference, approved: workspaceFileGrants(scope) }); }
    catch (error) {
      if (!(error instanceof ToolInputError)) views.report?.({ operation: 'views.chat.source', error });
      return undefined;
    }
  };
  return { ...views, scopeForRun, chatForRun,
    registerOfficeOpen: (runId: string, id: string) => { openedOffice.set(runId, id); },
    activeViewForRun: (runId: string) => scopeForRun(runId)?.activeViewId,
    allowedImage: (runId: string, reference: string) => visible(runId, reference)?.kind === 'image',
    allowedSource: (runId: string, reference: string) => reference.startsWith('DOC:')
      ? scopeForRun(runId)?.documentRefs?.includes(reference) === true : Boolean(visible(runId, reference)),
    openPage: (route: string, runId: string) => openWorkspaceTarget(scopeOf({ runId }), route, views.openPage),
    openOffice: (route: string, runId: string) => {
      const openPage = scopeForRun(runId)?.openPage;
      if (openPage) openPage(route.slice(2));
      else views.openPage(route);
    },
  };
}
