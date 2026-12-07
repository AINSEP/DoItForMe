import type { AssistantContext } from '../contracts/assistant-context.ts';
import { readViewerContext } from '../features/files/renderer/index.ts';
import { capturePageContext } from '../features/first-call/renderer/index.ts';
import { currentOfficeId } from '@difm/contracts';
import { currentViewId } from './views/routes.ts';
import { readPageHistory } from './page-history.ts';
import { readAssistantObject } from './shared/assistant-selection.ts';

export { clearAssistantObject, focusAssistantDocument, selectAssistantObject, useAssistantObject } from './shared/assistant-selection.ts';

export function assistantContextAt(hash: string): AssistantContext {
  const page = hash.replace(/^#\/?/u, '').split('?')[0] ?? '';
  return { page, object: readAssistantObject(hash) };
}

export function currentAssistantContext() {
  const context = assistantContextAt(location.hash);
  const pageContext = { ...capturePageContext(context, readViewerContext(location.hash)), pageHistory: readPageHistory(),
    assistantDockOpen: Boolean(document.querySelector('.difm-chat[data-view="dock"]:not([hidden])')) };
  const workspace = pageContext.workspace && { ...pageContext.workspace, timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone };
  return { activeViewId: currentViewId(), activeOfficeId: currentOfficeId(location.hash) ?? workspace?.viewer?.active?.officeId,
    assistantContext: context, workspace, pageContext };
}
