import type { ActionMode, RuntimeId } from '@difm/contracts';
import type { PluginPackages } from '../plugins/packages.ts';
import { bindActionRouter } from './router.ts';
import { actionTarget, type ActionModeStore } from './store.ts';
import type { ActionRuntimes } from './runtimes.ts';

type Changes = { stop: (mode: ActionMode) => void; computer: (target?: string) => string | undefined };
const defaultChanges: Changes = { stop: () => {}, computer: () => undefined };
function matchesPlugin(packages: Pick<PluginPackages, 'find'>, { id, tool }: { id: string; tool: string }) {
  const plugin = packages.find({ id });
  if (!plugin?.enabled || !plugin.bundled) return false;
  const definitions = plugin.contributions;
  return Boolean((definitions?.chatTools && Object.hasOwn(definitions.chatTools, tool)) ||
    (definitions?.actions && Object.hasOwn(definitions.actions, tool)) ||
    plugin.mcpServers.some((server) => server.writeTools?.includes(tool)));
}

export function bindActionModeRuntime({ store, runtimes, packages, changed, consent, integration, installRuntime }: {
  store: ActionModeStore;
  runtimes: ActionRuntimes;
  packages: Pick<PluginPackages, 'enabled' | 'find'>;
  changed: () => void;
  consent: Pick<Parameters<typeof bindActionRouter>[0], 'ownerAvailable' | 'askOwner'>;
  integration: (id: string, tool: string) => boolean;
  installRuntime: (id: RuntimeId) => Promise<void>;
}) {
  const active: Partial<Record<ActionMode, string>> = {};
  let hooks = defaultChanges;
  let sharedAvailable = () => false;
  const router = bindActionRouter({ store, changed,
    ...consent,
    resources: {
    plugin: (candidate) => matchesPlugin(packages, candidate) || integration(candidate.id, candidate.tool),
    shared: () => active['browser-tab'],
    sharedAvailable: () => sharedAvailable(),
    computer: (target) => hooks.computer(target),
  } });
  const publishActive = (mode: ActionMode, target?: string) => {
    if (active[mode] === target) return;
    if (target) active[mode] = target;
    else delete active[mode];
    changed();
  };
  const controls = bindModeControls(store, (mode) => hooks.stop(mode), changed);
  const runtimePlugin = (mode: ActionMode) => mode === 'computer' ? 'computer-use' : mode === 'plugin' ? null : 'browser-tab';
  const state = () => {
    const settings = store.settings();
    settings.enabled.computer &&= packages.enabled({ id: 'computer-use' });
    settings.enabled['browser-tab'] &&= packages.enabled({ id: 'browser-tab' });
    return { ...settings, active: { ...active } };
  };
  return { store, router, runtimes, publishActive, ...controls, state, changed,
    runtimePlugin, pluginEnabled: packages.enabled,
    attach: (next: Changes) => { hooks = next; },
    setSharedAvailable: (available: () => boolean) => { sharedAvailable = available; },
    stop: (mode: ActionMode) => hooks.stop(mode),
    install: (id: RuntimeId) => installRuntime(id), async remove() {
      hooks.stop('computer');
      await runtimes.computerRuntime.remove();
    },
    close: runtimes.close,
  };
}

function bindModeControls(store: ActionModeStore, stop: Changes['stop'], changed: () => void) {
  const permit = (mode: ActionMode, target: string, allow: boolean) => {
    store.permit(mode, actionTarget(mode, target), allow);
    if (!allow) stop(mode);
    changed();
  };
  const toggle = (mode: ActionMode, enabled: boolean) => {
    store.toggle(mode, enabled);
    if (!enabled) stop(mode);
    changed();
  };
  const setChromeIntegration = (enabled: boolean) => {
    store.setChromeIntegration(enabled);
    changed();
  };
  return { permit, toggle, setChromeIntegration };
}
