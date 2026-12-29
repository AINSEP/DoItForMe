import { useSyncExternalStore } from 'react';
import { Appearance } from '@jini-ai/theming/react';
import type { AppearanceState, ExportedTheme } from '@jini-ai/theming';
import type { BrowserAppearance } from '@jini-ai/theming/browser';
import { useI18n } from '@jini-ai/ui';
import { invoke } from '../bridge.ts';

/** Jini's Appearance page over the window's theme controller and the app's appearance commands. */
export function AppearanceSettings({ controller }: { controller: BrowserAppearance }) {
  const { state, scheme } = useSyncExternalStore(controller.subscribe, controller.getSnapshot);
  const { t } = useI18n();
  const change = (id: 'appearance.import' | 'appearance.remove', input: object) =>
    controller.update(() => invoke(id, input as { id: string }) as Promise<AppearanceState>);
  return <Appearance state={state} resolvedScheme={scheme}
    copy={{ modes: { system: t('System'), light: t('Light'), dark: t('Dark') } }} client={{
    set: (patch) => controller.set(patch),
    importTheme: (input) => change('appearance.import', input),
    remove: (input) => change('appearance.remove', input),
    exportActive: () => invoke('appearance.export', {}) as Promise<ExportedTheme>,
  }} />;
}
