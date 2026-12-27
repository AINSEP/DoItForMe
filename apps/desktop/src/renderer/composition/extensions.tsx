import { createElement, type ReactElement } from 'react';
import { useI18n, useT } from '@jini-ai/ui';
import { Markdown } from '@jini-ai/chat/react';
import { ConfirmDialog, Switch } from '@jini-ai/ui-kit/react';
import { useZipDrop } from '@jini-ai/admin/shell/components/InstallTabCard/use-zip-drop.hooks';
import * as views from '@difm/extensions/react';
import { bindExtensionActions, readBridge, invoke, bindSkillReviewActions } from '../bridge.ts';
import { TabBar, TabPanel } from '../components/SectionTabs.tsx';
import { VaultSecretInput } from '@difm/secrets-vault/react';
import { usePageTab } from '../hooks/use-page-tab.ts';
import { useFormats } from '../i18n/index.ts';
import { usePluginText } from '../i18n/plugin-text.ts';
import { InlinePageTabs } from '../pages/InlinePageTabs.tsx';
import { ChannelSetupHelp } from './messaging-notify.tsx';
import { Glyph } from '../shared/IconButton.tsx';
import { EmptyState, PageHeading } from '../shared/PageLayout.tsx';
import { DialogForm, DialogX, WorkspaceDialog, WorkspaceConfirmation } from '../shared/WorkspaceDialog.tsx';

import { skillGroupActions } from './skill-groups.ts';

const ui: views.ExtensionUi = {
  skillGroups: skillGroupActions,
  readBridge: () => bindExtensionActions(readBridge({ win: window })),
  ainsepStatus: () => invoke('browser.ainsep_status', {}),
  usePageTab, useFormats, useI18n, usePluginText, useT, useZipDrop,
  ChannelSetupHelp, DialogX, EmptyState, Glyph, InlinePageTabs, Markdown, PageHeading, TabBar, TabPanel,
  ConfirmDialog, VaultSecretInput, DialogForm, WorkspaceConfirmation, WorkspaceDialog,
  ToggleSwitch: ({ label, checked, disabled, onChange }) => <span title={label}>
    <Switch label="" checked={checked} disabled={disabled} agentHandle={false} attrs={{ 'aria-label': label }}
      onCheckedChange={({ checked }) => onChange(checked)} />
  </span>,
};

function bind<Props extends { ui: views.ExtensionUi }>(View: (props: Props) => ReactElement | null) {
  return function ExtensionView(props: Omit<Props, 'ui'>) {
    return createElement(View, { ...props, ui } as Props);
  };
}
export const AgentPlugins = bind(views.AgentPlugins);
export const ExternalMcpPanel = bind(views.ExternalMcpPanel);
export const Integrations = bind(views.Integrations);
export const Connectors = bind(views.Connectors);
export const PackageInspector = bind(views.PackageInspector);
export const PackageInstall = bind(views.PackageInstall);
export const PackagePanel = bind(views.PackagePanel);
export const PackageList = bind(views.PackageList);
export const PluginCatalog = bind(views.PluginCatalog);
export const PluginImprovements = bind(views.PluginImprovements);
export const PluginNotes = bind(views.PluginNotes);
export const PluginData = bind(views.PluginData);
export const Plugins = bind(views.Plugins);
export const SkillImport = bind(views.SkillImport);
export const Skills = bind(views.Skills);
export const ActionModeSettings = bind(views.ActionModeSettings);
export function ActionModeBanners({ bridge }: { bridge?: import('../../contracts/bridge.ts').DifmBridge }) {
  return <views.ActionModeBanners ui={ui} bridge={bindExtensionActions(bridge)} />;
}
export function useSkillsQuery<T>({ bridge, request }: { bridge: import('@difm/contracts').SkillsBridge; request: Parameters<import('@difm/contracts').SkillsBridge['request']>[0] }) {
  return views.useSkillsQuery<T>({ bridge: bindSkillReviewActions(bridge), request });
}
export const ActionRunModes = bind(views.ActionRunModes);
export const ActionModeAudit = bind(views.ActionModeAudit);
export const AinsepSettings = bind(views.AinsepSettings);
export const RuntimeControls = bind(views.RuntimeControls);
export const PluginRuntimeUsage = bind(views.PluginRuntimeUsage);
export const SkillReviewDialog = bind(views.SkillReviewDialog);
export const SkillHistoryDialog = bind(views.SkillHistoryDialog);
export const SkillLearning = bind(views.SkillLearning);
export const ComputerUseSettings = bind(views.ComputerUseSettings);
export const PluginConnectCard = bind(views.PluginConnectCard);
export const PluginControlSettings = bind(views.PluginControlSettings);

import { openKeysToolId } from '@difm/contracts';
import { agentControl } from '../page-publication.ts';
import { useAgentPicker } from './chat.tsx';
import type { ComponentProps } from 'react';

const agentSettingsUi: Omit<views.AgentSettingsUi, 'usePicker' | 'openKeys'> = {
  useT, Glyph, mark: agentControl, usePageTab,
  readEngines: (engineId) => invoke('workspace.setup.engines', { engineId }),
  readGemini: () => invoke('agent.geminiToolsStatus', {}),
  setupGemini: () => invoke('agent.setupGeminiTools', {}),
  readUsage: () => invoke('chat.usage', {}),
};
export function AgentSettings(props: Omit<ComponentProps<typeof views.AgentSettings>, 'ui'>) {
  const bridge = readBridge({ win: window });
  const chat = bridge?.chat;
  return <views.AgentSettings {...props} ui={{
    ...agentSettingsUi,
    usePicker: chat ? (input) => useAgentPicker({ ...input, bridge: chat }) : undefined,
    openKeys: bridge?.apiKeys ? () => invoke(openKeysToolId, {}) : undefined,
  }} />;
}
