import type { WorkspaceContext } from '../contracts/workspace-context.ts';
import type { DesktopRunScope } from './desktop-agent-turn-policy.ts';

export function activeWorkspaceFiles(workspace?: WorkspaceContext) {
  const { viewer, page, recordId } = workspace ?? {};
  const file = viewer?.active;
  if (file && file.key === `library:${file.id}`) {
    const library = [file.id];
    return { library, pdf: file.preview === 'pdf' ? library : [] };
  }
  const pdf = page === 'pdfs' && recordId ? [recordId] : [];
  return { library: pdf, pdf };
}

export function workspaceFileGrants(scope?: DesktopRunScope | null) {
  if (!scope) return;
  return [...(scope.approvedFileIds ?? []), ...(scope.activeFileIds ?? [])];
}
