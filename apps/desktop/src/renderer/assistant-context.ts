import { readRoute } from '@difm/contracts/route-location';
import type { AssistantContext } from '../contracts/assistant-context.ts';
import { readViewerContext } from './composition/files.ts';
import { capturePageContext } from './composition/page-context.ts';
import { currentOfficeId } from '@difm/contracts';
import { currentViewId } from './views/routes.ts';
import { readPageHistory } from './page-history.ts';
import { currentRouteHash, currentRouteRecords } from './shared/route-address.ts';
import { readAssistantObject } from './shared/assistant-selection.ts';

export { clearAssistantObject, focusAssistantDocument, selectAssistantObject } from './shared/assistant-selection.ts';

export function assistantContextAt(hash: string): AssistantContext {
  const page = hash.replace(/^#?\/?/u, '').split('?')[0] ?? '';
  return { page, object: readAssistantObject(hash) };
}

export function currentAssistantContext() {
  const hash = currentRouteHash();
  const context = { ...assistantContextAt(hash), object: readAssistantObject() };
  const pageContext = { ...capturePageContext(context, readViewerContext(hash)), pageHistory: readPageHistory(),
    assistantDockOpen: Boolean(document.querySelector('.difm-chat[data-view="dock"]:not([hidden])')) };
  const records = currentRouteRecords();
  pageContext.workspace = withRecordAddress(pageContext.workspace, records);
  const workspace = pageContext.workspace && { ...pageContext.workspace, timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone };
  return { activeViewId: currentViewId(), activeOfficeId: currentOfficeId(hash) ?? workspace?.viewer?.active?.officeId,
    assistantContext: context, workspace, pageContext: { ...pageContext, ...(records.length && { route: readRoute() }), routeRecords: records } };
}

function withRecordAddress(workspace: ReturnType<typeof capturePageContext>['workspace'], records: ReturnType<typeof currentRouteRecords>) {
  if (!workspace) return workspace;
  const visibleId = workspace.viewer?.active?.id ?? workspace.recordId;
  const selected = visibleId ? records.find(({ id }) => id === visibleId) : records[0];
  if (!selected) return workspace;
  return { ...workspace, recordId: /^[0-9a-f-]{36}$/iu.test(selected.id) ? selected.id : workspace.recordId, recordSlug: selected.slug };
}
