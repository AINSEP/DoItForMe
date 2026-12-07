import { mountOfficeEditor } from './notes-office.ts';
import { bindViewEditors } from '../bridges/views-documents.ts';
import { bindSlideAssets } from '../../slides/assets.ts';
import { wireDesign } from '../../design/ipc.ts';
import type { DesktopCommands } from '../../commands/service.ts';
import type { DesktopLibrary } from '../bridges/library-resources.ts';
import { type EmbeddedSources } from '../../views/embedded.ts';
import { createRecords } from '../../records/store.ts';
import { userCall, type DesktopRegistry } from '../../commands/service.ts';
import { redactSecrets } from '../../../contracts/redaction.ts';
import { bindTaskQuery, bindViewTaskQuery, registerViewInspection } from '../../../features/page-check/main/index.ts';
import { bindPageEffects } from '../../views/effects.ts';
import { bindSimulatedProvider } from '../../views/fake-provider.ts';
import { bindPageGrants } from '../../views/page-grants.ts';
import { bindPluginPageRuntime, registerPluginPageAccess, supportedPageCommands } from '../../views/plugin-page-runtime.ts';
import { bindContributionCatalog } from '../../views/contribution-catalog.ts';
import { bindTemplates } from '../../views/templates.ts';
import { bindDesktopWidgetFrames } from '../../views/widget-frame.ts';
import { bindWidgets, validateWidgets } from '../../views/widgets.ts';
import { registerViewsIpc } from '../../views/ipc.ts';
import { bindPageBundles } from '../../views/page-bundles.ts';
import { bindViewResolution, grantedRead } from '../../views/resolve.ts';
import { createViewStore } from '../../views/store.ts';
import { viewChannels } from '../../../contracts/views.ts';
import { bindPluginToolRead, requirePluginReadTool } from '../../plugins/invoke-tool.ts';
import { assertChatSender } from '../transport/sender.ts';
import type { ServicePorts } from '../ports.ts';
import type { createDesktopIntegrations } from '../integrations.ts';

export function wireViews({ db, publishChange, ipcMain, sender, shell, mcp, tasks, packages, protocol, browserWidgets, image, sources, registry, pluginTools, trash }: Pick<ServicePorts, 'publishChange' | 'ipcMain' | 'sender' | 'shell' | 'protocol' | 'browserWidgets'> &
  Pick<Awaited<ReturnType<typeof createDesktopIntegrations>>, 'db' | 'mcp' | 'tasks' | 'packages' | 'trash'> & { image: (reference: string) => boolean; sources: EmbeddedSources; registry: DesktopRegistry; pluginTools: Parameters<typeof bindPluginToolRead>[0] }) {
  const grants = bindPageGrants(db);
  const catalog = bindContributionCatalog(packages, { allows: grants.allows, commands: supportedPageCommands });
  const changed = () => queueMicrotask(() => publishChange({ channel: viewChannels.changed }));
  const records = createRecords(db, changed);
  const store = createViewStore({ db, trash, changed,
    validateWidgets: (draft) => validateWidgets(catalog, draft) });
  const templates = bindTemplates(catalog, store, records);
  const widgets = bindWidgets(catalog, store);
  const effects = bindPageEffects(db, bindSimulatedProvider(db));
  const pages = bindPluginPageRuntime({ catalog, grants, effects, store, changed });
  registerPluginPageAccess(registry, pages);
  const widgetFrame = (token: string) => pages.has(token) ? pages.frame(token) : widgets.frame(token);
  if (!browserWidgets) bindDesktopWidgetFrames(protocol, widgetFrame);
  const resolve = bindViewResolution({ store, records, widgets, mcp, pluginRead: bindPluginToolRead(pluginTools),
    queryTasks: bindViewTaskQuery(bindTaskQuery(tasks)), calendarToday: () => registry.invoke('calendar.today', {}, userCall()) });
  registerViewInspection({ registry, ready: catalog.ready, get: store.get, current: store.current, resolve,
    redactText: (input) => redactSecrets({ input }) });
  const bundles = bindPageBundles({ store, records, catalog, image, connector: (source) => {
    try {
      if (source.target === 'plugin') requirePluginReadTool(packages, source.id, source.tool);
      else grantedRead(mcp, source);
      return true;
    } catch { return false; }
  } });
  const { editors, officeSession } = bindViewEditors({ sources, db, store, changed, registry });
  mountOfficeEditor(registry, { ...sources, ready: catalog.ready, editors, officeSession, store });
  registerViewsIpc({ registry, editors, pages, effects, bundles, store, records, catalog, templates, widgets, resolve, shell, ipcMain,
    assertSender: ({ event }) => assertChatSender({ event, ports: sender }) });
  return { store, records, catalog, templates, editors, officeSession, widgetFrame, refreshPageAccess: pages.revokeUnavailable };
}

export function mountDesign({ commands, library, ...ports }: Omit<Parameters<typeof wireDesign>[0], 'assets' | 'navigate' | 'library'> & {
  commands: DesktopCommands; library: DesktopLibrary;
}) {
  wireDesign({ ...ports, library, assets: bindSlideAssets(library), navigate: (page) => { commands.navigate({ page }); } });
}

export { buildViewTools as viewCommands } from '../../views/tools.ts';
