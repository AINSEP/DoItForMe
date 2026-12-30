import type { ExtensionUi } from './ui.ts';
import { InstalledTabIcon, DownloadedTabIcon, MarketplaceTabIcon } from '@jini-ai/admin/screens/plugins/plugins-visuals';
import { UploadIcon } from '@jini-ai/admin/screens/plugins/agent-plugins-visuals';
import type { PluginFamily } from '@difm/contracts';
import { PackageInstall } from './PackageInstall.tsx';
import { PackageList } from './PackageList.tsx';
import { PluginCatalog } from './PluginCatalog.tsx';
import './packages.css';

export const packageTabs = [
  { id: 'installed', label: 'Installed', icon: <InstalledTabIcon /> },
  { id: 'downloaded', label: 'Downloaded', icon: <DownloadedTabIcon /> },
  { id: 'add', label: 'Add a plugin', icon: <UploadIcon /> },
  { id: 'marketplace', label: 'Marketplace', icon: <MarketplaceTabIcon />, tag: 'Soon' },
] as const;
export const packageTabIds = packageTabs.map(({ id }) => id);

export function PackagePanel({ ui, family, tab }: { family: PluginFamily; tab: string } & { ui: ExtensionUi }) {
  const { useT } = ui;
  const t = useT();
  const bridge = ui.readBridge()?.plugins;
  if (tab === 'marketplace') return <div className="difm-card"><ui.EmptyState title={t('Marketplace is coming soon')} /></div>;
  if (!bridge) return <div className="difm-card"><ui.EmptyState title={t('Open Do It For Me in the desktop app to manage plugins')} /></div>;
  if (tab === 'add') return <PackageInstall ui={ui} bridge={bridge} family={family} />;
  if (tab === 'downloaded' && family === 'agent' && bridge.searchCatalog) return <PluginCatalog ui={ui} bridge={bridge} family={family} />;
  return <PackageList ui={ui} bridge={bridge} family={family} downloaded={tab === 'downloaded'}
    includeAgentPlugins={family === 'regular' && tab === 'installed'} />;
}
