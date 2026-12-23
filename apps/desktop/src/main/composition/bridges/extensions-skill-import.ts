import type { IpcMain, IpcMainInvokeEvent } from 'electron';
import { SKILL_CHANNELS } from '../../../contracts/skill-import.ts';
import { bindSkillImportCommands, registerSkillGroupCommands } from '@difm/extensions/tools';
import { userCall, type DesktopRegistry } from '../../commands/service.ts';
import type { PluginPackages } from './extensions-adapters.ts';

export function registerSkillImports(ports: {
  registry: DesktopRegistry; packages: PluginPackages; changed: () => void;
  ipcMain: Pick<IpcMain, 'handle'>; assertSender: (input: { event: IpcMainInvokeEvent }) => void;
}) {
  const { registry, ipcMain, assertSender } = ports;
  bindSkillImportCommands(ports);
  registerSkillGroupCommands(ports);
  for (const [key, channel] of Object.entries(SKILL_CHANNELS)) {
    ipcMain.handle(channel, (event, raw: unknown) => {
      assertSender({ event });
      return registry.invoke('skill.' + key, raw, userCall());
    });
  }
}
