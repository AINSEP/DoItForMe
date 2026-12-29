/**
 * @file Paints the chosen theme (Jini theming) and follows changes made in Settings or by the assistant.
 * Imported only by main.tsx: the raw theme files are read by Vite.
 */
import { startAppearance } from '@jini-ai/theming/browser';
import type { AppearanceState } from '@jini-ai/theming';
import { defaultAdminTheme } from '@jini-ai/ui/theme';
import difmCss from '../../themes/difm/theme.css?raw';
import difmManifest from '../../themes/difm/manifest.json?raw';
import { builtInThemes } from '../../themes/registry.ts';
import { invoke } from '../bridge.ts';
import { setAppearanceController } from './appearance-controller.ts';

type Assets = Awaited<ReturnType<NonNullable<Parameters<typeof startAppearance>[0]['port']['backdrop']>>>
  & Awaited<ReturnType<NonNullable<Parameters<typeof startAppearance>[0]['port']['fonts']>>>;

/**
 * `live` follows the saved choice. A sticky note window has no command bridge, so it paints the look
 * the main window cached and takes its light or dark from it.
 */
export function startTheming({ live, onChange }: { live: boolean; onChange?: (listener: () => void) => () => void }) {
  const read = <T>(id: 'appearance.get' | 'appearance.set' | 'appearance.assets', input: object) => invoke(id, input as { id: string }) as Promise<T>;
  const controller = startAppearance({
    themes: builtInThemes({ manifest: JSON.parse(difmManifest) as unknown, css: difmCss }),
    fallback: defaultAdminTheme,
    cacheKey: 'difm.appearance',
    live,
    port: {
      get: () => read<AppearanceState>('appearance.get', {}),
      set: (patch) => read<AppearanceState>('appearance.set', patch),
      subscribe: onChange,
      fonts: (input) => read<Assets>('appearance.assets', input),
      backdrop: (input) => read<Assets>('appearance.assets', input),
    },
    onError: (error) => console.warn('The theme could not be read.', error instanceof Error ? error.name : typeof error),
  });
  setAppearanceController(controller);
  if (!live) document.documentElement.dataset['theme'] = controller.getSnapshot().scheme;
  return controller;
}
