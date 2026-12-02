import type { IpcMain, IpcMainInvokeEvent } from 'electron';
import { SECRET_CHANNELS, secretAnswer, secretCreate, secretRotate, secretVersion } from '../contracts/secrets.ts';
import type { McpCredentials } from './external-mcp-store.ts';
import type { ExternalMcp } from './external-mcp.ts';
import type { SecretCards } from './secret-cards.ts';
import type { PluginSecretRefs } from './secret-refs.ts';
import { publicSecret, type DesktopSecrets } from './secrets.ts';
import type { PluginControlStore } from './plugins/control-store.ts';
import type { ScopedControls } from './plugins/scoped-controls.ts';

export function registerSecretsIpc({ ipcMain, assertSender, secrets, cards, mcpRefs, pluginRefs, mcp, controlStore, scoped }: {
  ipcMain: Pick<IpcMain, 'handle'>; assertSender: (input: { event: IpcMainInvokeEvent }) => void;
  secrets: DesktopSecrets; cards: SecretCards; mcpRefs: McpCredentials; pluginRefs: PluginSecretRefs; mcp: ExternalMcp;
  controlStore?: PluginControlStore; scoped?: ScopedControls;
}) {
  const handle = ({ channel, message, action }: { channel: string; message: string; action: (input: unknown) => unknown }) => {
    ipcMain.handle(channel, async (event, input: unknown) => {
      assertSender({ event });
      try { return await action(input); } catch { throw new Error(message); }
    });
  };
  handle({ channel: SECRET_CHANNELS.list, message: 'Could not list saved secrets.', action: async () => {
    return (await secrets.list()).map((row) => publicSecret({ row, usedBy: [
      ...mcpRefs.users(row).map(({ label }) => `MCP · ${label}`),
      ...pluginRefs.users(row).map(({ id }) => `Plugin · ${id}`),
      ...(controlStore?.users(row) ?? []).map(({ id }) => `Plugin · ${id}`),
    ] }));
  } });
  handle({ channel: SECRET_CHANNELS.create, message: 'Could not save the secret. Check the value, label and vault key.', action: async (input) => {
    await secrets.create(secretCreate.parse(input));
  } });
  handle({ channel: SECRET_CHANNELS.rotate, message: 'Could not rotate the secret. Refresh the list and try again.', action: async (input) => {
    const change = secretRotate.parse(input);
    await secrets.rotate(change);
    scoped?.secretChanged(change);
    mcp.disconnectSecret(change);
  } });
  handle({ channel: SECRET_CHANNELS.delete, message: 'Could not delete the secret. Refresh the list and try again.', action: async (input) => {
    const change = secretVersion.parse(input);
    const users = mcpRefs.users(change);
    const plugins = controlStore?.users(change) ?? [];
    if (await secrets.delete(change)) {
      for (const user of users) mcp.disconnectServer(user);
      for (const { id } of plugins) scoped?.invalidate(id);
    }
  } });
  handle({ channel: SECRET_CHANNELS.answer, message: 'This form is no longer waiting or the value is invalid.', action: (input) => {
    cards.answer(secretAnswer.parse(input));
  } });
}
