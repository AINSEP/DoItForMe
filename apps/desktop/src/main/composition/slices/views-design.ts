import { mountOfficeEditor } from './notes-office.ts';
import { bindViewEditors } from '../bridges/views-documents.ts';
import type { DesktopCommands } from '../../commands/service.ts';
import { designChannels, designCommandId, designRequest, viewChannels, viewRequest } from '@difm/contracts';
import { bindContributionCatalog, bindPageBundles, bindPageEffects, bindPageGrants, bindPluginPageRuntime, bindSimulatedProvider, bindTemplates, bindViewResolution, bindWidgets, createCaptureWaits, supportedPageCommands, validateWidgets } from '@difm/views-design/adapters';
import { invokeViewRequest, registerDesignCommands, registerViewCommands } from '@difm/views-design/tools';
import { createDesignStore, createViewStore } from '../bridges/views-storage.ts';
import { bindDesignAssets } from '../bridges/views-design-assets.ts';
import { grantedRead, readViewConnector } from '../bridges/views-connectors.ts';
import { bindDesktopWidgetFrames } from '../bridges/views-frames.ts';
import { createCheckedIpc, type AssertSender } from '../transport/handle-ipc.ts';
import type { DesktopLibrary } from '../bridges/library-resources.ts';
import { type EmbeddedSources } from '../../views/embedded.ts';
import { bindViewRecords } from '../bridges/views-records.ts';
import { userCall, type DesktopRegistry } from '../../commands/service.ts';
import { redactSecrets } from '../../../contracts/redaction.ts';
import { registerViewInspection } from '../../../features/page-check/main/index.ts';
import { bindPluginToolRead, requirePluginReadTool } from '../../plugins/invoke-tool.ts';
import { assertChatSender } from '../transport/sender.ts';
import type { ServicePorts } from '../ports.ts';
import type { createDesktopIntegrations } from '../integrations.ts';

export function bindViewsDesign({ db, publishChange, ipcMain, sender, shell, mcp, tasks, packages, protocol, browserWidgets, image, sources, registry, pluginTools, trash, diagnostics }: Pick<ServicePorts, 'publishChange' | 'ipcMain' | 'sender' | 'shell' | 'protocol' | 'browserWidgets' | 'diagnostics'> &
  Pick<Awaited<ReturnType<typeof createDesktopIntegrations>>, 'db' | 'mcp' | 'tasks' | 'packages' | 'trash'> & { image: (reference: string) => boolean; sources: EmbeddedSources; registry: DesktopRegistry; pluginTools: Parameters<typeof bindPluginToolRead>[0] }) {
  const grants = bindPageGrants(db);
  const catalog = bindContributionCatalog(packages, { allows: grants.allows, commands: supportedPageCommands });
  const changed = () => queueMicrotask(() => publishChange({ channel: viewChannels.changed }));
  const { records, queryTasks } = bindViewRecords({ db, changed, tasks });
  const store = createViewStore({ db, trash, changed,
    validateWidgets: (draft) => validateWidgets(catalog, draft) });
  const templates = bindTemplates(catalog, store, records, diagnostics?.record);
  const widgets = bindWidgets(catalog, store);
  const effects = bindPageEffects(db, bindSimulatedProvider(db), diagnostics?.record);
  const pages = bindPluginPageRuntime({ catalog, grants, effects, store, changed });
  const widgetFrame = (token: string) => pages.has(token) ? pages.frame(token) : widgets.frame(token);
  if (!browserWidgets) bindDesktopWidgetFrames(protocol, widgetFrame, diagnostics?.record);
  const pluginRead = bindPluginToolRead(pluginTools);
  const resolve = bindViewResolution({ store, records, widgets,
    readConnector: (source, args, signal) => source.target === 'plugin'
      ? pluginRead({ id: source.id, tool: source.tool, arguments: args }, signal)
      : readViewConnector(mcp, source, args, signal, diagnostics?.record),
    queryTasks, calendarToday: () => registry.describe('calendar.today') ? registry.invoke('calendar.today', {}, userCall()) : Promise.resolve({ rows: [] }) });
  registerViewInspection({ registry, ready: catalog.ready, get: store.get, current: store.current, resolve,
    redactText: (input) => redactSecrets({ input }) });
  const bundles = bindPageBundles({ store, records, catalog, image, connector: (source) => {
    try {
      if (source.target === 'plugin') requirePluginReadTool(packages, source.id, source.tool);
      else grantedRead(mcp, source);
      return true;
    } catch (error) {
      if (!(error instanceof Error)) diagnostics?.record({ operation: 'views.bundle.connector', error });
      return false;
    }
  } });
  const { editors, officeSession } = bindViewEditors({ sources, db, store, changed, registry, report: diagnostics?.record });
  mountOfficeEditor(registry, { ...sources, ready: catalog.ready, editors, officeSession, store });
  registerViewCommands({ registry, editors, pages, effects, bundles, store, records, catalog, templates, widgets, resolve,
    user: userCall, openExternal: (href) => shell.openExternal(href) });
  const ipc = createCheckedIpc({ ipcMain, assertSender: ({ event }) => assertChatSender({ event, ports: sender }) });
  ipc.handlePort(viewChannels.request, viewRequest, (request) => invokeViewRequest(request, (id, input) => registry.invoke(id, input, userCall())));
  return { store, records, catalog, templates, editors, officeSession, widgetFrame, report: diagnostics?.record, refreshPageAccess: pages.revokeUnavailable };
}

export function mountDesign({ commands, library, diagnostics, db, trash, publishChange, registry, ipcMain, assertSender }:
  Pick<ServicePorts, 'ipcMain' | 'publishChange' | 'diagnostics'> &
  Pick<Parameters<typeof bindViewsDesign>[0], 'db' | 'trash' | 'registry'> & {
    commands: DesktopCommands; library: DesktopLibrary; assertSender: AssertSender;
  }) {
  const store = createDesignStore({ db, trash, changed: () => publishChange({ channel: designChannels.changed }) });
  registerDesignCommands({ registry, store, waits: createCaptureWaits(), ...bindDesignAssets({ library, commands, diagnostics }) });
  const ipc = createCheckedIpc({ ipcMain, assertSender });
  ipc.handlePort(designChannels.request, designRequest, ({ type, ...input }) =>
    registry.invoke(designCommandId(type), input, userCall()));
}

export { buildViewTools as viewCommands } from '@difm/views-design/tools';
export { bindViewsDesign as wireViews };
