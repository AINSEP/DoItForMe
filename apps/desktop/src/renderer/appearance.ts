/**
 * @file Sets the initial theme and interface font. Display settings from the profile database
 * take over once the app loads. The root's data-font selects the --font-sans stack.
 */
import { interfaceFont, type InterfaceFont } from '../contracts/app-data.ts';
import { installDifmTheme } from './theme/difm-theme.ts';

export function readLegacyFont(): InterfaceFont {
  return interfaceFont.safeParse(sessionStorage.getItem('difm.font')).data ?? 'inter';
}

export function applyFont(font: InterfaceFont) {
  document.documentElement.dataset['font'] = font;
}

/** Before React mounts: the font, and the OS theme so there is no light flash in dark mode. */
export function applyFirstPaintAppearance() {
  const override = interfaceFont.safeParse(new URLSearchParams(location.search).get('font')).data;
  applyFont(override ?? readLegacyFont());
  const root = document.documentElement;
  if (!root.dataset['theme']) {
    const resolved = window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
    root.dataset['theme'] = resolved;
    root.style.colorScheme = resolved;
  }
  installDifmTheme({ root });
}
