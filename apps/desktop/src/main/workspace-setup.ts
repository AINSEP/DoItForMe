import type { IpcMain, IpcMainInvokeEvent } from 'electron';
import { z } from 'zod';
import { setupChannels, type SetupEngine } from '../contracts/workspace-setup.ts';
import type { AppValues } from './app-values.ts';
import { emptyInput } from './commands/actions.ts';
import { command, userCall, type DesktopRegistry } from './commands/service.ts';

export function registerSetupIpc({ registry, ipcMain, assertSender, values, engines }: {
  registry: DesktopRegistry; ipcMain: Pick<IpcMain, 'handle'>; assertSender: (input: { event: IpcMainInvokeEvent }) => void;
  values: AppValues; engines: () => Promise<SetupEngine[]>;
}) {
  let scan: Promise<SetupEngine[]> | undefined;
  const key = 'workspace-setup-complete';
  registry.register(command({ id: 'workspace.setup.read', description: 'Read whether first-run setup was completed.',
    input: emptyInput, output: z.strictObject({ complete: z.boolean() }), uiOnly: true, risk: 'read',
    apply: () => ({ complete: values.read({ key }) === true }) }));
  registry.register(command({ id: 'workspace.setup.engines', description: 'Check local engine installation and sign-in.',
    input: emptyInput, output: z.array(z.strictObject({
      id: z.string(), name: z.string(), command: z.string(), status: z.enum(['missing-cli', 'ok', 'missing', 'unknown']),
    })), uiOnly: true, risk: 'read',
    apply: () => { scan ??= engines().finally(() => { scan = undefined; }); return scan; } }));
  registry.register(command({ id: 'workspace.setup.complete', description: 'Mark first-run setup as completed.',
    input: emptyInput, output: z.void(), outputSchema: {}, uiOnly: true, risk: 'local-reversible',
    apply: () => { values.set({ key, value: true }); } }));
  for (const action of ['read', 'engines', 'complete'] as const) {
    ipcMain.handle(setupChannels[action], (event) => {
      assertSender({ event });
      return registry.invoke('workspace.setup.' + action, {}, userCall());
    });
  }
}
