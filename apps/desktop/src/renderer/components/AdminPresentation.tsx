import type { ReactNode } from 'react';
import { AdminKitProvider, type AdminKit } from '@jini-ai/admin/react/kit';
import { useAgentPluginFileTree } from '@jini-ai/admin/agent-plugins/react';
import { CodeWithLines, CodeWrapToggle, Icon, InfoTip, RemixIcon, SettingsDialogShell, useCodeWrap } from '@jini-ai/ui';
import { PreviewModalShell } from '@jini-ai/ui/preview-modal-shell';
import { Notice, Spinner } from '@jini-ai/ui-kit/react';

const components = { Icon, InfoTip, SettingsDialogShell, Notice, Spinner, PreviewModalShell, RemixIcon, CodeWithLines, CodeWrapToggle } satisfies
  Pick<AdminKit['components'], 'Icon' | 'InfoTip' | 'SettingsDialogShell' | 'Notice' | 'Spinner' | 'PreviewModalShell' | 'RemixIcon' | 'CodeWithLines' | 'CodeWrapToggle'>;
const hooks = { useAgentPluginFileTree, useCodeWrap } satisfies Pick<AdminKit['hooks'], 'useAgentPluginFileTree' | 'useCodeWrap'>;

/** The published rows and canvas use these slots. Keep the binding scoped to presentational screens. */
export function AdminPresentation({ children }: { children: ReactNode }) {
  // The provider's contract is the entire admin kit, even when a consumer only renders primitives.
  return <AdminKitProvider kit={{ components, hooks } as unknown as AdminKit}>{children}</AdminKitProvider>;
}
