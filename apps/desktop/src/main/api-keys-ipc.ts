import type { IpcMain, IpcMainInvokeEvent } from 'electron';
import { API_KEY_CHANNELS, apiKeyRequest, openKeysToolId } from '../contracts/api-keys.ts';
import type { bindApiKeys } from './api-keys.ts';
import { emptyInput, jsonOutput, command } from './commands/actions.ts';
import { userCall, type DesktopRegistry } from './commands/service.ts';

export function registerApiKeysIpc({ registry, ipcMain, assertSender, request, open }: {
  registry: DesktopRegistry; ipcMain: Pick<IpcMain, 'handle'>; assertSender: (input: { event: IpcMainInvokeEvent }) => void;
  request: ReturnType<typeof bindApiKeys>; open: () => void;
}) {
  registry.register(command({ output: jsonOutput, id: openKeysToolId, description: 'Open the API keys dialog for the user to enter credentials.',
    input: emptyInput, risk: 'local-reversible', apply: () => { open(); return { opened: true }; } }));
  for (const input of apiKeyRequest.options) {
    const name = input.shape.action.value;
    registry.register(command({ output: jsonOutput, id: 'keys.' + name, description: 'Manage API keys in the local vault.', input,
      risk: name === 'list' ? 'read' : 'secret', uiOnly: true, apply: request }));
  }
  ipcMain.handle(API_KEY_CHANNELS.open, (event) => { assertSender({ event }); return registry.invoke(openKeysToolId, {}, userCall()); });
  ipcMain.handle(API_KEY_CHANNELS.request, async (event, raw: unknown) => {
    assertSender({ event });
    try {
      const input = apiKeyRequest.parse(raw);
      return await registry.invoke('keys.' + input.action, input, userCall());
    } catch { throw new Error('Could not complete the API key request.'); }
  });
}
