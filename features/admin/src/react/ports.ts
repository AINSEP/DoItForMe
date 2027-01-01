import type { ComponentType, ReactNode, ComponentPropsWithRef } from 'react';
import type { I18nContextValue, SettingsDialogTab } from '@jini-ai/ui';
import type { ApiKeysBridge, PluginCatalogs } from '@difm/contracts';

type Translate = I18nContextValue['t'];
type Children = { children: ReactNode };
type IconButtonProps = Omit<ComponentPropsWithRef<'button'>, 'type' | 'title' | 'aria-label'> & { label: string; icon: string };

export type AdminUi = {
  Button: ComponentType<Children & { variant: 'secondary'; className?: string; disabled?: boolean; onPress: () => void }>;
  ConfirmDialog: ComponentType<{ open: boolean; title: string; body: ReactNode; confirmLabel: string; cancelLabel: string;
    tone: 'danger'; consequence: string; agentMayConfirm: false; pending: boolean; onCancel: () => void; onConfirm: () => Promise<void> }>;
  useT: () => Translate;
  useI18n: () => I18nContextValue;
  useFormats: () => {
    t: Translate; locale: string;
    number: (value: number, options?: Intl.NumberFormatOptions) => string;
    date: (value: Date | number, options?: Intl.DateTimeFormatOptions) => string;
  };
  Glyph: ComponentType<{ name: string; size?: number }>;
  IconButton: ComponentType<IconButtonProps>;
  PageHeading: ComponentType<{ title: string; description?: string; actions?: ReactNode }>;
  EmptyState: ComponentType<{ title: string; hint?: string; action?: ReactNode }>;
  useNativeDialog(input: { open: true; title: string; pending?: boolean; onClose(): void; agentHandle: false },
    options: { initialFocus(): void }): { titleId: string; props: Pick<ComponentPropsWithRef<'dialog'>, 'ref' | 'onCancel'> };
  DialogX: ComponentType<{ onClose: () => void; disabled?: boolean; label?: string }>;
  Disclosure: ComponentType<Children & { label: string; className?: string }>;
  TabBar: ComponentType<{ tabs: readonly { id: string; label: string }[]; active: string; select: (id: string) => void; group: string; label: string }>;
  TabPanel: ComponentType<Children & { group: string; active: string }>;
  WorkspaceModal: ComponentType<Children & { title: string; size?: 'large' | 'wide'; onClose: () => void }>;
  VaultSecretInput: ComponentType<ComponentPropsWithRef<'input'> & { label: string; toggleLabels: { show: string; hide: string } }>;
  ApiKeysDialog: ComponentType<{ bridge: ApiKeysBridge; openLink?: AdminUi['openLink']; close: () => void; managed: () => void; saved: () => void }>;
  usePageTab: (input: { route: string; ids: readonly string[]; fallback: string }) => { tab: string; onTabChange: (id: string) => void };
  InlinePageTabs: ComponentType<{
    route: string; label: string; tabs: readonly [SettingsDialogTab, ...SettingsDialogTab[]];
    groups?: readonly { label: string; ids: readonly string[] }[];
    aliases?: Readonly<Record<string, string>>;
  }>;
  locales: Readonly<{ en: string; es: string }>;
  themeModes: readonly ('system' | 'light' | 'dark')[];
  themeChoices: Readonly<Record<'system' | 'light' | 'dark', { label: string; icon: string }>>;
  agentControl: (id: 'settings-wrap-tabs', label: string) => Record<string, string>;
  pluginTranslator: (catalogs: PluginCatalogs | undefined, i18n: I18nContextValue) => Translate;
  openLink?: (input: { url: string }) => Promise<void>;
};
