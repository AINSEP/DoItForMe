import type { ExtensionUi } from '../ui.ts';
import { InstallTabCard, InstallTabOption } from '@jini-ai/admin/shell/components/InstallTabCard/InstallTabCard';
import '@jini-ai/admin/shell/components/InstallTabCard/install-tab-card.css';

export function PluginConnectCard({ ui, id, title, description, busy, enabled, connect }: {
  id: string; title: string; description: string; busy: boolean; enabled: boolean; connect: () => void;
} & { ui: ExtensionUi }) {
  const { useT } = ui;
  const t = useT();
  return <InstallTabCard titleId={id} title={title}>
    <InstallTabOption>
      <p>{description}</p>
      <button type="button" className="difm-button" disabled={busy || !enabled} onClick={connect}>{t('Sign in with browser')}</button>
    </InstallTabOption>
  </InstallTabCard>;
}
