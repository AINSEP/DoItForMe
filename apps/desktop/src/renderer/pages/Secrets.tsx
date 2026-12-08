import { useMemo } from 'react';
import { SecretsPage } from '@difm/secrets-vault/react';
import { readBridge, vaultKeyActions, vaultLoginActions, vaultSecretActions } from '../bridge.ts';
import { ApiKeysDialog } from '../components/api-keys/ApiKeysLauncher.tsx';
import { TabBar, TabPanel } from '../components/SectionTabs.tsx';
import { vaultDialogUi } from '../composition/vault-ui.ts';
import { usePageTab } from '../hooks/use-page-tab.ts';
import { useFormats } from '../i18n/index.ts';
import { EmptyState, PageHeading } from '../shared/PageLayout.tsx';

const ui = { ...vaultDialogUi, ApiKeysDialog, TabBar, TabPanel, EmptyState, PageHeading };

export function Secrets() {
  const bridge = readBridge({ win: window });
  const secrets = useMemo(() => bridge?.secrets && vaultSecretActions(bridge.secrets), [bridge?.secrets]);
  const logins = useMemo(() => bridge?.logins && vaultLoginActions(bridge.logins), [bridge?.logins]);
  return <SecretsPage {...{ ui, secrets, logins, usePageTab, useFormats }} keys={vaultKeyActions(bridge)} />;
}
