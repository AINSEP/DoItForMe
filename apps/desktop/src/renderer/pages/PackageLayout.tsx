import { useT } from '@jini-ai/ui';
import { InstalledTabIcon, DownloadedTabIcon, MarketplaceTabIcon } from '@jini-ai/admin/screens/plugins/plugins-visuals';
import { UploadIcon } from '@jini-ai/admin/screens/plugins/agent-plugins-visuals';
import type { PluginFamily } from '../../contracts/plugins.ts';
import { readBridge } from '../bridge.ts';
import { PackageInstall } from './PackageInstall.tsx';
import { PackageList } from './PackageList.tsx';
import { EmptyState } from '../shared/PageLayout.tsx';
import './packages.css';

export const packageTabs = [
  { id: 'installed', label: 'Installed', icon: <InstalledTabIcon /> },
  { id: 'downloaded', label: 'Downloaded', icon: <DownloadedTabIcon /> },
  { id: 'add', label: 'Add a plugin', icon: <UploadIcon /> },
  { id: 'marketplace', label: 'Marketplace', icon: <MarketplaceTabIcon />, tag: 'Soon' },
] as const;
export const packageTabIds = packageTabs.map(({ id }) => id);

export function PackagePanel({ family, tab }: { family: PluginFamily; tab: string }) {
  const t = useT();
  const bridge = readBridge({ win: window })?.plugins;
  if (tab === 'marketplace') return <div className="difm-card"><EmptyState title={t('Marketplace is coming soon')} /></div>;
  if (!bridge) return <div className="difm-card"><EmptyState title={t('Open Do It For Me in Electron to manage plugins')} /></div>;
  if (tab === 'add') return <PackageInstall bridge={bridge} family={family} />;
  return <PackageList bridge={bridge} family={family} downloaded={tab === 'downloaded'}
    includeAgentPlugins={family === 'regular' && tab === 'installed'} />;
}
