import { fastApiId } from '../../../contracts/fast-api.ts';
import { type FastApiKeys } from '../../fast-api-keys.ts';
import { PLUGIN_CHANNELS } from '../../../contracts/plugins.ts';
import { createAgentSelectionStore } from '../../desktop-agent-selection.ts';
import { startDesktopInventory } from '../../desktop-inventory-cache.ts';
import { scheduleChangedChannel } from '../../../contracts/schedules.ts';
import type { ServicePorts } from '../ports.ts';

export function bindKeyChange({ selection, fastApi, inventory, publishChange }: {
  selection: ReturnType<typeof createAgentSelectionStore>; fastApi: FastApiKeys;
  inventory: ReturnType<typeof startDesktopInventory>; publishChange: ServicePorts['publishChange'];
}) {
  return () => {
    const selected = selection.read();
    const cli = selection.readCli();
    if (selected?.agentId === fastApiId && !fastApi.supports(selected.model) && cli) selection.save({ selection: cli });
    inventory.publish();
    publishChange({ channel: scheduleChangedChannel });
    publishChange({ channel: PLUGIN_CHANNELS.changed });
  };
}
