import { useMemo } from 'react';
import { useT } from '@jini-ai/ui';
import { DEFAULT_PROVIDER_PRESETS } from '@jini-ai/integrations/media-providers/catalog';
import type { ApiKeysBridge, LoginsBridge } from '@difm/contracts';
import { configureApiKeyProviders } from '@difm/secrets-vault';
import {
  ApiKeysDialog as KeyDialog, ApiKeysLauncher as KeyLauncher, LoginApprovalPrompt as ApprovalPrompt, Passwords, SecretsPage,
  VaultSecretInput, useKeyInventory, type ApiKeysDialogProps, type ApiKeysLauncherProps, type ApiKeyUi, type VaultDialogUi,
} from '@difm/secrets-vault/react';
import { invoke, readBridge, vaultKeyActions, vaultLoginActions, vaultSecretActions } from '../bridge.ts';
import { TabBar, TabPanel } from '../components/SectionTabs.tsx';
import { usePageTab } from '../hooks/use-page-tab.ts';
import { useFormats } from '../i18n/index.ts';
import { usePluginText } from '../i18n/plugin-text.ts';
import { Glyph, IconButton } from '../shared/IconButton.tsx';
import { EmptyState, PageHeading } from '../shared/PageLayout.tsx';
import { DialogForm, WorkspaceConfirmation, WorkspaceDialog } from '../shared/WorkspaceDialog.tsx';

const vaultDialogUi = { DialogForm, WorkspaceConfirmation, WorkspaceDialog, IconButton, VaultSecretInput } satisfies VaultDialogUi;
const keyUi: ApiKeyUi = {
  useT, useFormats, usePluginText, Glyph, WorkspaceDialog, WorkspaceConfirmation,
  providers: configureApiKeyProviders(DEFAULT_PROVIDER_PRESETS),
};

function useLoginActions(logins?: LoginsBridge) {
  return useMemo(() => logins && { ...vaultLoginActions(logins),
    runSetRedact: async (input: { id: string; on: boolean }) => { await invoke('logins.set_redact_in_chat', input); } }, [logins]);
}

function usePasswords() {
  const actions = useLoginActions(readBridge({ win: window })?.logins);
  return actions && <Passwords bridge={actions} ui={vaultDialogUi} useTranslate={useT} />;
}

const keyView = { ui: keyUi, useInventory: useKeyInventory, usePasswords };

export function ApiKeysLauncher({ bridge, ...props }: ApiKeysLauncherProps & { bridge: ApiKeysBridge }) {
  return <KeyLauncher {...keyView} actions={bridge} {...props} />;
}

export function ApiKeysDialog({ bridge, close, ...props }: ApiKeysDialogProps & { bridge: ApiKeysBridge }) {
  return <KeyDialog {...keyView} actions={bridge} close={close} {...props} />;
}

export function LoginApprovalPrompt({ bridge }: { bridge?: LoginsBridge }) {
  return <ApprovalPrompt bridge={useLoginActions(bridge)} WorkspaceDialog={WorkspaceDialog} />;
}

const pageUi = { ...vaultDialogUi, ApiKeysDialog, TabBar, TabPanel, EmptyState, PageHeading };

export function Secrets() {
  const bridge = readBridge({ win: window });
  const secretsBridge = bridge?.secrets;
  const secrets = useMemo(() => secretsBridge && vaultSecretActions(secretsBridge), [secretsBridge]);
  const logins = useLoginActions(bridge?.logins);
  return <SecretsPage ui={pageUi} {...{ secrets, logins, usePageTab, useFormats }} keys={vaultKeyActions(bridge)} />;
}
