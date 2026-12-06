import { createDomPageDriver, createDriverPagePort } from '@jini-ai/agentic/dom';
import type { LivePageOperation } from '../contracts/live-document.ts';
import { workspacePagePublication } from './page-publication.ts';
import { currentAssistantContext } from './assistant-context.ts';

/** Renderer-only port. Jini owns handle resolution, writable fields and observations. */
export async function operateWorkspacePage({ capabilityId, input }: LivePageOperation, signal: AbortSignal) {
  // No assistant transcript, plugin iframe, sidebar or native window belongs to this driver.
  const root = document.querySelector('.difm-page-content') ?? document.createDocumentFragment();
  const driver = createDomPageDriver({ root, pages: {} }, { publication: workspacePagePublication, currentPage: root instanceof Element ? root.getAttribute('data-agent-page') ?? undefined : undefined });
  const result = await createDriverPagePort({ driver }).execute({ capabilityId, input }, { signal });
  const snapshot = capabilityId === 'page.find_elements' ? currentAssistantContext().pageContext : undefined;
  return { result, snapshot };
}
