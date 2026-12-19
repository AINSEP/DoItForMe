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

function openWorkspaceTarget(scope: DesktopRunScope | undefined, route: string, fallback: ChatPages['openPage']) {
  if (!scope?.openPage) return fallback(route);
  updateRunWorkspace(scope, readWorkspaceContext(route));
  scope.openPage(route.replace(/^#\//u, ''));
}

export function bindChatPages({ scopeOf, library, views }: { scopeOf: ScopeOf; library: DesktopLibrary; views: ChatPages }) {
  // This was the rationale for the former bridge-owned override.
  /* The run scope is a snapshot from turn start, so an item opened mid-run is kept here too. */
  // Jini keeps one mutable snapshot per run, so Office activation updates that snapshot directly.
  const scopeForRun = (runId: string) => scopeOf({ runId }) ?? undefined;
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
    activeViewForRun: (runId: string) => scopeForRun(runId)?.activeViewId,
    allowedImage: (runId: string, reference: string) => visible(runId, reference)?.kind === 'image',
    allowedSource: (runId: string, reference: string) => reference.startsWith('DOC:')
      ? scopeForRun(runId)?.documentRefs?.includes(reference) === true : Boolean(visible(runId, reference)),
    openPage: (route: string, runId: string) => openWorkspaceTarget(scopeForRun(runId), route, views.openPage),
    openOffice: (route: string, runId: string) => {
      const openPage = scopeForRun(runId)?.openPage;
      if (openPage) openPage(route.slice(2));
      else views.openPage(route);
    },
  };
}
