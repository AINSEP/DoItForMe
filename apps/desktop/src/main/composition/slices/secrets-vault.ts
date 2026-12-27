import { randomUUID } from 'node:crypto';
import { type ChatVaultKeys as FastApiKeys } from '../bridges/vault-chat.ts';
import { PLUGIN_CHANNELS } from '../../../contracts/plugins.ts';
import { createAgentSelectionStore } from '../../desktop-agent-selection.ts';
import { startDesktopInventory } from '../../desktop-inventory-cache.ts';
import { scheduleChangedChannel } from '../../../contracts/schedules.ts';
import type { ServicePorts } from '../ports.ts';

import { fastApiId, API_KEY_CHANNELS, apiKeyRequest, loginChannel, openKeysToolId, SECRET_CHANNELS, type VaultLoginDestination } from '@difm/contracts';
import { bindKeyCommands, bindLoginCommands, bindSecretCommands } from '@difm/secrets-vault/tools';
import type { IpcMainInvokeEvent } from 'electron';
import { userCall, type DesktopRegistry } from '../../commands/service.ts';
import { auditLoginTarget } from '../bridges/admin-activity.ts';
import { redactData, redactSecrets } from '../../../contracts/redaction.ts';
import type { createDesktopIntegrations } from '../integrations.ts';
import type { bindWorkspaceCredentials } from '../bridges/vault-extensions.ts';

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

type Transport = Pick<ServicePorts, 'ipcMain'> & {
  registry: DesktopRegistry;
  assertSender: (input: { event: IpcMainInvokeEvent }) => void;
};
type Integrations = Awaited<ReturnType<typeof createDesktopIntegrations>>;

/** Both hosts install these wire aliases over the same typed command registry. */
export function bindVaultLogins({ registry, ipcMain, assertSender, secrets, cards, changed, target, unshareableOrigin }: Transport &
  Pick<Integrations, 'secrets' | 'cards'> & { changed(): void; target: VaultLoginDestination; unshareableOrigin?: string }) {
  const close = bindLoginCommands(registry, { newId: randomUUID, vault: secrets.logins, cards, changed, target, unshareableOrigin,
    auditLoginTarget, redactData, publicLoginText: (input) => redactSecrets({ input }, { policy: 'exact-only' }) });
  ipcMain.handle(loginChannel, async (event, raw: unknown) => {
    assertSender({ event });
    try { return await registry.invoke('logins.manage', raw, userCall()) ?? undefined; }
    catch (error) { throw vaultWireError('Could not complete the password action. Check the form and try again.', error); }
  });
  return close;
}

type VaultSurfaces = Transport & Pick<Integrations, 'secrets' | 'cards' | 'mcpRefs' | 'pluginRefs' | 'mcp' | 'fastApi' | 'controlStore' | 'scoped'> & {
  apiKeys: ReturnType<typeof bindWorkspaceCredentials>['apiKeys'];
  keysChanged(): void;
  publishChange: ServicePorts['publishChange'];
};

export function bindSecretsVault(ports: VaultSurfaces) {
  bindKeySurface(ports);
  bindSecretSurface(ports);
}

function bindKeySurface({ registry, ipcMain, assertSender, apiKeys, keysChanged, publishChange }: VaultSurfaces) {
  bindKeyCommands({ registry, request: async (input, caller) => {
    const result = await apiKeys(input, caller);
    if (input.action !== 'list') keysChanged();
    return result;
  }, open: () => publishChange({ channel: API_KEY_CHANNELS.open }) });
  ipcMain.handle(API_KEY_CHANNELS.open, (event) => { assertSender({ event }); return registry.invoke(openKeysToolId, {}, userCall()); });
  ipcMain.handle(API_KEY_CHANNELS.request, async (event, raw: unknown) => {
    assertSender({ event });
    try {
      const input = apiKeyRequest.parse(raw);
      return await registry.invoke('keys.' + input.action, input, userCall());
    } catch (error) { throw vaultWireError('Could not complete the API key request.', error); }
  });
}

function bindSecretSurface({ registry, ipcMain, assertSender, secrets, mcpRefs, pluginRefs, mcp, cards, fastApi, keysChanged, controlStore, scoped }: VaultSurfaces) {
  bindSecretCommands(registry, {
    secrets, cards, usedBy: (row) => [
      ...mcpRefs.users(row).map(({ label }) => `MCP · ${label}`), ...fastApi.usedBy(row),
      ...pluginRefs.users(row).map(({ id }) => `Plugin · ${id}`), ...controlStore.users(row).map(({ id }) => `Plugin · ${id}`),
    ], rotated: (input) => { scoped.secretChanged(input); mcp.disconnectSecret(input); },
    prepareDelete: (row) => {
      const users = mcpRefs.users(row);
      const plugins = controlStore.users(row);
      return () => {
        for (const user of users) mcp.disconnectServer(user);
        for (const { id } of plugins) scoped.invalidate(id);
        keysChanged();
      };
    },
  });
  const messages = {
    list: 'Could not list saved secrets.', create: 'Could not save the secret. Check the value, label and vault key.',
    rotate: 'Could not rotate the secret. Refresh the list and try again.', delete: 'Could not delete the secret. Refresh the list and try again.',
    answer: 'This form is no longer waiting or the value is invalid.',
    cardStatus: 'Could not check the credential card.',
  };
  for (const action of Object.keys(SECRET_CHANNELS) as (keyof typeof SECRET_CHANNELS)[]) {
    ipcMain.handle(SECRET_CHANNELS[action], async (event, input: unknown) => {
      assertSender({ event });
      try { return await registry.invoke('secrets.' + action, input ?? {}, userCall()) ?? undefined; }
      catch (error) { throw vaultWireError(messages[action], error); }
    });
  }
}

// Retain the legacy wire copy without losing the original incident correlation inside R1d.
function vaultWireError(message: string, cause: unknown) { return new Error(message, { cause }); }
