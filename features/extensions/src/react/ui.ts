import type { ComponentType, ComponentProps, FormEvent, ReactNode } from 'react';
import type { RemixIcon, SettingsDialogTab, useT, useI18n } from '@jini-ai/ui';
import type { ConfirmDialogProps, SecretInput } from '@jini-ai/ui-kit/react';
import type { useZipDrop } from '@jini-ai/admin/shell/components/InstallTabCard/use-zip-drop.hooks';
import type { AinsepStatus, PluginCatalogs, SecretsBridge } from '@difm/contracts';

import type { ActionModeActions, ComputerActions, IntegrationActions, PackageActions, SkillGroupActions, SkillReviewActions } from './ui-actions.ts';

export type ExtensionBridge = {
  actionModes?: ActionModeActions;
  computerUse?: ComputerActions;
  plugins?: PackageActions;
  skills?: SkillReviewActions;
  mcp?: IntegrationActions;
  secrets?: Pick<SecretsBridge, 'list'>;
};

type Tab = { id: string; label: string; icon?: ReactNode; tag?: string; handle?: string };
type Icon = ComponentProps<typeof RemixIcon>;

export interface ExtensionUi {
  skillGroups?: SkillGroupActions;
  readBridge(): ExtensionBridge | undefined;
  ainsepStatus(): Promise<AinsepStatus>;
  useT: typeof useT;
  useI18n: typeof useI18n;
  useZipDrop: typeof useZipDrop;
  usePluginText(catalogs: PluginCatalogs | undefined): ReturnType<typeof useT>;
  useFormats(): { t: ReturnType<typeof useT>; date(value: Date | number, options?: Intl.DateTimeFormatOptions): string; number(value: number, options?: Intl.NumberFormatOptions): string };
  usePageTab(input: { route: string; ids: readonly string[]; fallback: string }): { tab: string; onTabChange(id: string): void };
  Glyph: ComponentType<Icon>;
  Markdown: ComponentType<{ children: string }>;
  InlinePageTabs: ComponentType<{ route: string; label: string; tabs: readonly [SettingsDialogTab, ...SettingsDialogTab[]] }>;
  TabBar: ComponentType<{ tabs: readonly Tab[]; active: string; select(id: string): void; group: string; label: string }>;
  TabPanel: ComponentType<{ group: string; active: string; children: ReactNode }>;
  PageHeading: ComponentType<{ title: string; description?: string }>;
  EmptyState: ComponentType<{ title: string; hint?: string; action?: ReactNode }>;
  ToggleSwitch: ComponentType<{ label: string; checked: boolean; disabled?: boolean; onChange(checked: boolean): void }>;
  ChannelSetupHelp: ComponentType<{ url: string; label: string }>;
  ConfirmDialog: ComponentType<ConfirmDialogProps>;
  WorkspaceConfirmation: ComponentType<Pick<ConfirmDialogProps, 'title' | 'body' | 'cancelLabel' | 'confirmLabel' | 'tone' | 'pending' | 'onCancel' | 'onConfirm'>>;
  WorkspaceDialog: ComponentType<{ title: string; size?: 'small' | 'medium' | 'large' | 'wide'; onClose(): void; pending?: boolean; closeLabel?: string; children: ReactNode }>;
  DialogForm: ComponentType<{ children: ReactNode; actions: ReactNode; onSubmit(event: FormEvent<HTMLFormElement>): void }>;
  DialogX: ComponentType<{ onClose(): void }>;
  VaultSecretInput: ComponentType<Omit<ComponentProps<typeof SecretInput>, 'revealed' | 'onRevealedChange' | 'useSecretRevealHook'>>;
}
