import type { FileGrantScope, WorkspaceContext } from '@difm/contracts';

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

export function workspaceFileGrants(scope?: FileGrantScope | null) {
  if (!scope) return;
  return [...(scope.approvedFileIds ?? []), ...(scope.activeFileIds ?? [])];
}
