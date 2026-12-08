import type { ReactNode } from 'react';
import { useAgentPluginFileTree } from '@jini-ai/admin/agent-plugins/react';
import { AdminKitProvider, type AdminKit } from '@jini-ai/admin/react/kit';
import { CodeWithLines, CodeWrapToggle, Icon, InfoTip, RemixIcon, SettingsDialogShell, useCodeWrap, useI18n } from '@jini-ai/ui';
import { AdminPresentation as AdminViewPresentation } from '@difm/admin/react';
import { dictionaries } from '../i18n/dictionaries.ts';
import { PreviewModalShell } from '@jini-ai/ui/preview-modal-shell';
import { Notice, Spinner } from '@jini-ai/ui-kit/react';

/** The desktop screens use this subset of the admin presentation ports. */
const presentationKit: { components: Partial<AdminKit['components']>; hooks: Partial<AdminKit['hooks']> } = {
  components: { Icon, InfoTip, SettingsDialogShell, Notice, Spinner, PreviewModalShell, RemixIcon, CodeWithLines, CodeWrapToggle },
  hooks: { useAgentPluginFileTree, useCodeWrap },
};

function DesktopAdminKit({ children }: { children: ReactNode }) {
  return <AdminKitProvider kit={presentationKit as AdminKit}>{children}</AdminKitProvider>;
}

export function AdminPresentation({ children }: { children: ReactNode }) {
  const { locale } = useI18n();
  const dictionary = Object.hasOwn(dictionaries, locale) ? dictionaries[locale as keyof typeof dictionaries] : dictionaries.en;
  return <AdminViewPresentation dictionary={dictionary} Kit={DesktopAdminKit}>{children}</AdminViewPresentation>;
}
