import type { ReactNode } from 'react';
import { AdminKitProvider, type AdminKit } from '@jini-ai/admin/react/kit';
import { Icon, InfoTip, SettingsDialogShell } from '@jini-ai/ui';
import { Notice, Spinner } from '@jini-ai/ui-kit/react';

const components = { Icon, InfoTip, SettingsDialogShell, Notice, Spinner } satisfies
  Pick<AdminKit['components'], 'Icon' | 'InfoTip' | 'SettingsDialogShell' | 'Notice' | 'Spinner'>;

/** The published rows and canvas use these slots. Keep the binding scoped to presentational screens. */
export function AdminPresentation({ children }: { children: ReactNode }) {
  // The provider's contract is the entire admin kit, even when a consumer only renders primitives.
  return <AdminKitProvider kit={{ components } as AdminKit}>{children}</AdminKitProvider>;
}
