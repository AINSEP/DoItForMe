import { currentRouteHash } from '../shared/route-address.ts';
import { viewIdFromHash } from '@difm/contracts';
export { customPanel, customPanelId, fallbackViewPanel, isSavedPageRoute, isWorkspacePageRoute, pluginPagePanels, viewHash, viewPanels, viewsPanel, viewsPanelId } from '@difm/contracts';

export function currentViewId() {
  return viewIdFromHash(currentRouteHash());
}
