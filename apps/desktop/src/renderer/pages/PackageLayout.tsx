import { useState } from 'react';
import { Dialog } from '@jini-ai/ui-kit/react';
import '@jini-ai/ui-kit/react/native/styles.css';
import { InstalledTabIcon, DownloadedTabIcon, MarketplaceTabIcon } from '@jini-ai/admin/screens/plugins/plugins-visuals';
import { UploadIcon } from '@jini-ai/admin/screens/plugins/agent-plugins-visuals';
import { createPluginRules } from '@jini-ai/admin/screens/plugins/rules';
import { InstallTabCard, InstallTabOption } from '@jini-ai/admin/shell/components/InstallTabCard/InstallTabCard';
import '@jini-ai/admin/shell/components/InstallTabCard/install-tab-card.css';
import { EmptyState } from './PageLayout.tsx';
import './packages.css';

export const packageTabs = [
  { id: 'installed', label: 'Installed', icon: <InstalledTabIcon /> },
  { id: 'downloaded', label: 'Downloaded', icon: <DownloadedTabIcon /> },
  { id: 'add', label: 'Add a plugin', icon: <UploadIcon /> },
  { id: 'marketplace', label: 'Marketplace', icon: <MarketplaceTabIcon />, tag: 'Soon' },
] as const;
export const packageTabIds = packageTabs.map(({ id }) => id);
export const english = (key: string) => key;
export const useEnglish = () => 'en';
export const pluginRules = createPluginRules({
  productName: 'DoItForMe', translate: ({ key }) => key,
  describeApiError: ({ fallback }) => fallback,
  isApiError: (error): error is Error => error instanceof Error,
  isProviderSettingRequired: ({ field }) => field.required === true,
});

export function PackageUpload({ label = 'Add a plugin', accept = '.zip' }: { label?: string; accept?: string }) {
  const [names, setNames] = useState<string[]>([]);
  return (
    <InstallTabCard titleId="difm-install-title" title={label} lede="Preview a local package.">
      <InstallTabOption heading="Choose a file" hint="Files selected here stay in this window.">
        <label className="difm-package-upload">
          <UploadIcon size={26} />
          <span>{names.join(', ') || 'Choose a local file'}</span>
          <input type="file" aria-label="Choose a local file" accept={accept}
            onChange={(event) => setNames(Array.from(event.currentTarget.files ?? [], ({ name }) => name))} />
        </label>
      </InstallTabOption>
    </InstallTabCard>
  );
}

export function MarketplacePreview() {
  return <div className="difm-card"><EmptyState title="Marketplace is coming soon" hint="Installed and downloaded packages appear in their own tabs." /></div>;
}

export function PackagePreview({ name, onClose }: { name: string; onClose: () => void }) {
  return (
    <Dialog open title={name} onClose={onClose}>
      <p>Sample package. No package files are available in this preview.</p>
      <button className="difm-button" type="button" onClick={onClose}>Close</button>
    </Dialog>
  );
}
