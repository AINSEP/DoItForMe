import { savedChartActions } from '@difm/views-design/tools';
import { createPlaygroundCanvas } from '@difm/admin/adapters';
import { registerCanvasCommands, registerSavedChartCommands } from '@difm/admin/tools';
import { APP_DATA_CHANNELS } from '../contracts/app-data.ts';
import { bindAdminCharts } from './composition/bridges/admin-charts.ts';
import { userCall, type DesktopRegistry } from './commands/service.ts';

export function registerSavedCharts(ports: Parameters<typeof bindAdminCharts>[0], registry: DesktopRegistry) {
  const charts = bindAdminCharts(ports);
  registerSavedChartCommands(registry, charts);
  registerCanvasCommands(registry, createPlaygroundCanvas({ db: ports.db, changed: ports.changed, newId: ports.newId, charts }));
  const actions = savedChartActions((id, input) => registry.invoke(id, input, userCall()));
  return [
    { channel: APP_DATA_CHANNELS.saveChart, action: actions.save },
    { channel: APP_DATA_CHANNELS.listCharts, action: actions.list },
    { channel: APP_DATA_CHANNELS.changeChart, action: actions.change },
  ];
}
