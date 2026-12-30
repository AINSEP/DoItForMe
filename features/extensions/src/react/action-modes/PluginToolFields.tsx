import type { InstalledPackage } from '@difm/contracts';
import { useState } from 'react';
import { useInstalledPackages } from '../PackageList.tsx';
import type { ExtensionUi } from '../ui.ts';

type Tool = { name: string; title: string };

// Only bundled, enabled plugins can be routed to, and only tools that declare a title can be offered by name.
function titledTools({ contributions }: InstalledPackage): Tool[] {
  const chat = Object.entries(contributions?.chatTools ?? {}).map(([name, title]) => ({ name, title }));
  const actions = Object.entries(contributions?.actions ?? {}).map(([name, { label }]) => ({ name, title: label }));
  return [...chat, ...actions];
}

function PluginOption({ ui, plugin }: { plugin: InstalledPackage } & { ui: ExtensionUi }) {
  const { usePluginText } = ui;
  const t = usePluginText(plugin.i18n);
  return <option value={plugin.id}>{t(plugin.contributions?.displayName ?? plugin.name)}</option>;
}

function ToolSelect({ ui, plugin }: { plugin: InstalledPackage } & { ui: ExtensionUi }) {
  const { useT, usePluginText } = ui;
  const t = useT();
  const pluginText = usePluginText(plugin.i18n);
  return <label>{t('Tool')}<select name="tool" required>
    {titledTools(plugin).map(({ name, title }) => <option key={name} value={name}>{pluginText(title)}</option>)}
  </select></label>;
}

export function usePluginChoices({ ui, useInstalledPackagesHook = useInstalledPackages }: { ui: ExtensionUi; useInstalledPackagesHook?: typeof useInstalledPackages }) {
  const { packages } = useInstalledPackagesHook({ bridge: ui.readBridge()?.plugins });
  return (packages ?? []).filter((plugin) => plugin.enabled && plugin.bundled && titledTools(plugin).length);
}

export function PluginToolFields({ ui, plugins }: { plugins: readonly InstalledPackage[] } & { ui: ExtensionUi }) {
  const { useT } = ui;
  const t = useT();
  const [id, setId] = useState('');
  const selected = plugins.find((plugin) => plugin.id === id);
  if (!plugins.length) return null;
  return <>
    <label>{t('Plugin')}<select name="plugin" value={selected ? id : ''} onChange={(event) => setId(event.target.value)}>
      <option value="">{t('None')}</option>
      {plugins.map((plugin) => <PluginOption ui={ui} key={plugin.id} plugin={plugin} />)}
    </select></label>
    {/* Keyed so a plugin change never keeps the previous plugin's tool selected. */}
    {selected && <ToolSelect ui={ui} key={selected.id} plugin={selected} />}
  </>;
}
