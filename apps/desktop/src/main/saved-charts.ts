import { registerSavedChartCommands } from '@difm/admin/tools';
import { chartChanges, chartSpec, APP_DATA_CHANNELS } from '../contracts/app-data.ts';
import { bindAdminCharts } from './composition/bridges/admin-charts.ts';
import { userCall, type DesktopRegistry } from './commands/service.ts';

export function registerSavedCharts(ports: Parameters<typeof bindAdminCharts>[0], registry: DesktopRegistry) {
  registerSavedChartCommands(registry, bindAdminCharts(ports));
  return [
    { channel: APP_DATA_CHANNELS.saveChart, action: (input: unknown) => registry.invoke('visualization.save', chartSpec.parse(input), userCall()) },
    { channel: APP_DATA_CHANNELS.listCharts, action: () => registry.invoke('visualization.list', {}, userCall()) },
    { channel: APP_DATA_CHANNELS.changeChart, action: (input: unknown) => registry.invoke('visualization.change', chartChanges.parse(input), userCall()) },
  ];
}
