import { workspaceFileGrants } from '../workspace-files.ts';
import type { CommandCaller, DesktopRegistry } from '../commands/service.ts';
import type { DesktopRunScope } from '../desktop-agent-turn-policy.ts';
import type { DesktopLibrary } from '../composition/bridges/library-resources.ts';
import type { PluginSecretRefs } from '../composition/bridges/vault-ports.ts';
import type { VaultCredentialUse } from '@difm/contracts';
import { registerPluginActions as registerActions } from '../composition/bridges/extensions-adapters.ts';
import { bindPluginMedia } from './action-media.ts';
import type { LocalPluginMcp } from './local-mcp.ts';
import type { ActionRouter } from '../action-modes/router.ts';
import type { PluginPackages } from './packages.ts';

type Ports = {
  registry: DesktopRegistry; router?: ActionRouter; packages: PluginPackages; call: LocalPluginMcp; library: DesktopLibrary;
  credentials: { pluginRefs: Pick<PluginSecretRefs, 'get'>; secrets: VaultCredentialUse };
  scopeOf: (input: { runId: string }) => DesktopRunScope | null;
};

export function registerPluginActions({ registry, router, packages, call, credentials, library, scopeOf }: Ports) {
  registerActions<CommandCaller>({ registry, packages, call, credentials, scopeFor: (caller) => {
    const scope = scopeOf({ runId: caller.turn });
    const signal = caller.signal;
    if (!signal || !scope || scope.task || (scope.toolProfile !== 'full' && !scope.phone)) return;
    return {
      signal, access: bindPluginMedia({ library, chatId: scope.scheduled ? undefined : scope.libraryChatId, approved: workspaceFileGrants(scope) }),
      reportProgress: scope.reportProgress, emit: caller.tool?.options?.emitSurface, check: () => scope.phone?.check(),
      perform: (target, operation, run) => router
        ? router.perform({ mode: 'plugin', target, operation, caller: { ...caller, chatScope: scope } }, run)
        : run(),
    };
  } });
}
