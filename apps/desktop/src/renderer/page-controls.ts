import { readRoute } from '@difm/contracts/route-location';
import { currentRouteHash } from './shared/route-address.ts';
import { createRendererPagePort } from '@jini-ai/agentic/dom';
import { HOME_PANEL_ID, libraryRouteAliases, type PageContextSnapshot } from '@difm/contracts';
import { waitForLiveEditor } from '@difm/notes-office/react';
import type { LivePageOperation } from '../contracts/live-document.ts';
import { workspaceControlsFor } from './page-publication.ts';
import { currentAssistantContext } from './assistant-context.ts';

function destinationMounted(destination: string) {
  const [path = '', query] = destination.split('?', 2);
  const hashes = [readRoute(), currentRouteHash()];
  if (!hashes.some((hash) => {
    const [current, search] = hash.split('?', 2);
    const params = new URLSearchParams(search);
    return path === current && [...new URLSearchParams(query)].every(([key, value]) => params.get(key) === value);
  })) return false;
  const mountedPath = currentRouteHash().split('?')[0]!;
  const route = mountedPath.startsWith('/plugin/') ? mountedPath.slice(1) : mountedPath.split('/')[1] ?? '';
  if (route === HOME_PANEL_ID) return Boolean(document.querySelector('.difm-main[data-chat-page="true"]'));
  return document.querySelector('.difm-page-content')?.getAttribute('data-agent-page') === (libraryRouteAliases.get(route) ?? route);
}

function observedSelection(snapshot: PageContextSnapshot, id: unknown) {
  const { selection, assistant, workspace } = snapshot;
  const deckId = selection?.kind === 'slide' ? selection.parentId : undefined;
  return typeof id === 'string' && [selection?.id, deckId, assistant?.object?.id, workspace?.viewer?.active?.key].includes(id);
}

async function observeDestination(destination: string, entityId: unknown, expiresAt: number, signal: AbortSignal) {
  // The existing same-window chat event sets the hash before React mounts the destination.
  await waitForLiveEditor({
    read: () => {
      if (!destinationMounted(destination)) return;
      return entityId === undefined || observedSelection(currentAssistantContext().pageContext, entityId) ? true : undefined;
    },
    isCurrent: () => true, expiresAt: Math.min(expiresAt - 100, Date.now() + 1000), signal,
  });
  signal.throwIfAborted();
  const snapshot = destinationMounted(destination) ? currentAssistantContext().pageContext : undefined;
  return { result: Boolean(snapshot && observedSelection(snapshot, entityId)), snapshot };
}

/** Renderer-only port. Jini owns handle resolution, writable fields and observations. */
export async function operateWorkspacePage({ capabilityId, input, expiresAt }: LivePageOperation & { expiresAt: number }, signal: AbortSignal) {
  if (capabilityId === 'page.context') {
    const { destination, entityId } = input;
    return typeof destination === 'string' ? observeDestination(destination, entityId, expiresAt, signal)
      : { result: null, snapshot: currentAssistantContext().pageContext };
  }
  // No assistant transcript, plugin iframe, sidebar or native window belongs to this driver.
  const root = document.querySelector('.difm-page-content') ?? document.createDocumentFragment();
  const port = createRendererPagePort({ root, pages: {} }, { driver: { publication: workspaceControlsFor(root),
    currentPage: root instanceof Element ? root.getAttribute('data-agent-page') ?? undefined : undefined } });
  const result = await port.execute({ capabilityId, input }, { signal });
  const snapshot = capabilityId === 'page.find_elements' ? currentAssistantContext().pageContext : undefined;
  return { result, snapshot };
}
