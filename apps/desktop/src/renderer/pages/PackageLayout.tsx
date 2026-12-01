import { InstalledTabIcon, DownloadedTabIcon, MarketplaceTabIcon } from '@jini-ai/admin/screens/plugins/plugins-visuals';
import { UploadIcon } from '@jini-ai/admin/screens/plugins/agent-plugins-visuals';
import { EmptyState } from './PageLayout.tsx';
import './packages.css';

export const packageTabs = [
  { id: 'installed', label: 'Installed', icon: <InstalledTabIcon /> },
  { id: 'downloaded', label: 'Downloaded', icon: <DownloadedTabIcon /> },
  { id: 'add', label: 'Add a plugin', icon: <UploadIcon /> },
  { id: 'marketplace', label: 'Marketplace', icon: <MarketplaceTabIcon />, tag: 'Soon' },
] as const;
export const packageTabIds = packageTabs.map(({ id }) => id);

export function PackageEmpty({ agent, downloaded }: { agent?: boolean; downloaded?: boolean }) {
  const type = agent ? 'agent plugins' : 'plugins';
  const status = downloaded ? 'downloaded' : 'installed';
  return <div className="difm-card"><EmptyState title={`No ${type} ${status} yet`} hint="Plugin installation is currently unavailable." /></div>;
}

export function PackageUnavailable() {
  return <div className="difm-card"><EmptyState title="Plugin installation is currently unavailable" /></div>;
}

export function MarketplacePreview() {
  return <div className="difm-card"><EmptyState title="Marketplace is coming soon" /></div>;
}
