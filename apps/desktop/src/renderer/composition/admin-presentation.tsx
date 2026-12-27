import type { ReactNode } from 'react';
import { useAgentPluginFileTree } from '@jini-ai/admin/agent-plugins/react';
import { AdminKitProvider, type AdminKitInput } from '@jini-ai/admin/react/kit';
import { CodeWithLines, CodeWrapToggle, Icon, InfoTip, RemixIcon, SettingsDialogShell, useCodeWrap, useI18n } from '@jini-ai/ui';
import { AdminPresentation as AdminViewPresentation } from '@difm/admin/react';
import { dictionaries } from '../i18n/dictionaries.ts';
import { PreviewModalShell } from '@jini-ai/ui/preview-modal-shell';
import { Notice, Spinner, useConfirmController } from '@jini-ai/ui-kit/react';
import { useNativeDialog } from '@jini-ai/ui-kit/react/native';
import { useFocusTrap } from '@jini-ai/ui/panel-kit';

function unsupported(): never {
  throw new Error('This admin capability is unavailable in the desktop presentation.');
}

/** The desktop screens use this subset of the admin presentation ports. */
export const presentationKit = {
  components: {
    Icon, InfoTip, SettingsDialogShell, Notice, Spinner, PreviewModalShell, RemixIcon, CodeWithLines, CodeWrapToggle,
    Button: unsupported,
    IconButton: unsupported,
    TextField: unsupported,
    TextArea: unsupported,
    Select: unsupported,
    Switch: unsupported,
    Dialog: unsupported,
    ConfirmDialog: unsupported,
    Tabs: unsupported,
    Menu: unsupported,
    Badge: unsupported,
    Lightbox: unsupported,
    WidgetSelect: unsupported,
    TabBar: unsupported,
    HtmlEditor: unsupported,
    ErrorNotice: unsupported,
    Toast: unsupported,
    I18nProvider: unsupported,
    SecretInput: unsupported,
    SeeMore: unsupported,
    SearchableModelSelect: unsupported,
    FileDropzone: unsupported,
  },
  hooks: {
    useAgentPluginFileTree, useCodeWrap, useConfirmController, useNativeDialog, useFocusTrap,
    useAdminLocale: unsupported,
    useAgentHandle: unsupported,
    useDirtyGuard: unsupported,
    useSettlementGeneration: unsupported,
    useT: unsupported,
    useTabBarKeyboard: unsupported,
    useSerialWrites: unsupported,
    useInfoTip: unsupported,
    usePanelPosition: unsupported,
    useSelectDropdown: unsupported,
    useTabbedDialog: unsupported,
    useCopyToClipboard: unsupported,
    useExecutionCredential: unsupported,
    useSettingsSlice: unsupported,
    useStandingDraftAutosave: unsupported,
    useWiredCopyToClipboard: unsupported,
    useCursorPages: unsupported,
    useI18n: unsupported,
    useDebouncedHtmlPreview: unsupported,
  },
  get query() { return unsupported(); },
  get mediaProviders() { return unsupported(); },
  get theme() { return unsupported(); },
  get values() { return unsupported(); },
  get chat() { return unsupported(); },
} satisfies AdminKitInput;

function DesktopAdminKit({ children }: { children: ReactNode }) {
  return <AdminKitProvider kit={presentationKit}>{children}</AdminKitProvider>;
}

export function AdminPresentation({ children }: { children: ReactNode }) {
  const { locale } = useI18n();
  const dictionary = Object.hasOwn(dictionaries, locale) ? dictionaries[locale as keyof typeof dictionaries] : dictionaries.en;
  return <AdminViewPresentation dictionary={dictionary} Kit={DesktopAdminKit}>{children}</AdminViewPresentation>;
}
