/**
 * Jini's appearance service over this profile. Jini keeps the theme, font, accent and imported themes
 * in appearance.json; light, dark or system stays in the display setting `theme`, so the mode a person
 * already chose is kept and the existing color scheme switches keep working.
 */
import { readFileSync } from 'node:fs';
import { createAppearance, createAppearanceFileStore, type AppearanceService } from '@jini-ai/theming/server';
import type { AppearanceState, ColorMode } from '@jini-ai/theming';
import { builtInThemes } from '../../themes/registry.ts';
import type { AppValues } from '../app-values.ts';

// Each file is named in full so the build and the boundary guard can see what is read.
const manifestFile = new URL('../../themes/difm/manifest.json', import.meta.url);
const styleFile = new URL('../../themes/difm/theme.css', import.meta.url);

export async function createDesktopAppearance({ userData, values, changed }: {
  userData: string; values: Pick<AppValues, 'read' | 'setAll'>; changed: () => void;
}): Promise<AppearanceService> {
  const manifest: unknown = JSON.parse(readFileSync(manifestFile, 'utf8'));
  const base = createAppearance(await createAppearanceFileStore({ directory: userData }),
    { themes: builtInThemes({ manifest, css: readFileSync(styleFile, 'utf8') }) });
  // Editing theme tokens is left out until Jini's editor can be trusted to save into the chosen
  // color scheme (its override mode stays on the first one). Without `tokenOverrides` Jini's page hides it.
  const withMode = ({ tokenOverrides: _leftOut, ...state }: AppearanceState): AppearanceState =>
    ({ ...state, mode: (values.read({ key: 'theme' }) ?? 'system') as ColorMode });
  const publish = (state: AppearanceState) => {
    changed();
    return withMode(state);
  };
  return {
    ...base,
    get: async () => withMode(await base.get()),
    set: async (input, call) => {
      if ('tokens' in input) throw new Error('Editing theme tokens is not available yet.');
      const state = await base.set(input, call);
      if ('mode' in input && input.mode) values.setAll({ entries: [['theme', input.mode]] });
      return publish(state);
    },
    importTheme: async (input, call) => publish(await base.importTheme(input, call)),
    remove: async (input, call) => publish(await base.remove(input, call)),
  };
}
