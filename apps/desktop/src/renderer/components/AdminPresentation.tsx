import type { ReactNode } from 'react';
import { useAgentPluginFileTree } from '@jini-ai/admin/agent-plugins/react';
import { AdminKitProvider, type AdminKit } from '@jini-ai/admin/react/kit';
import { CodeWithLines, CodeWrapToggle, Icon, InfoTip, RemixIcon, SettingsDialogShell, useCodeWrap } from '@jini-ai/ui';
import { PreviewModalShell } from '@jini-ai/ui/preview-modal-shell';
import { Notice, Spinner } from '@jini-ai/ui-kit/react';

const presentationKit: { components: Partial<AdminKit['components']>; hooks: Partial<AdminKit['hooks']> } = {
  components: { Icon, InfoTip, SettingsDialogShell, Notice, Spinner, PreviewModalShell, RemixIcon, CodeWithLines, CodeWrapToggle },
  hooks: { useAgentPluginFileTree, useCodeWrap },
};

/** The desktop screens use this subset of the admin presentation ports. */
export function AdminPresentation({ children }: { children: ReactNode }) {
  return <AdminKitProvider kit={presentationKit as AdminKit}>{children}</AdminKitProvider>;
}
