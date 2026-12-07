import { type DesktopRegistry } from '../../commands/service.ts';
import { registerPluginCatalog } from '../../commands/plugins.ts';
import { bindApiKeys } from '../../api-keys.ts';
import { bindCredentialRequests } from '../../plugins/credential-tool.ts';
import { type PluginControlStore } from '../../plugins/control-store.ts';
import { type ScopedControls } from '../../plugins/scoped-controls.ts';
import { createSecretCards } from '../../secret-cards.ts';
import { bindPluginSetup } from '../../plugins/setup-status.ts';

export function bindWorkspaceCredentials(ports: Parameters<typeof bindApiKeys>[0] & {
  cards: ReturnType<typeof createSecretCards>; registry: DesktopRegistry; pluginsChanged: () => void; scoped: ScopedControls;
  controlStore: PluginControlStore; health: Parameters<typeof bindPluginSetup>[0]['health'];
}) {
  const apiKeys = bindApiKeys(ports);
  const pluginSetup = bindPluginSetup({ ...ports, keys: apiKeys.pluginRows });
  registerPluginCatalog({ ...ports, setup: pluginSetup, changed: ports.pluginsChanged });
  return { apiKeys, pluginSetup, credentialRequests: bindCredentialRequests({ cards: ports.cards, apiKeys }) };
}
