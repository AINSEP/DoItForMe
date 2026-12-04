/**
 * @file Interface font and first-paint theme. The font is one CSS variable (`--font-sans`) that
 * `data-font` on <html> switches between Inter and Geist; the choice lives in localStorage so it
 * applies before the first paint. The saved light/dark preference arrives later from the app
 * database through Jini's theme hook, which overwrites the first-paint guess below.
 */
export const interfaceFonts = ['inter', 'geist'] as const;
export type InterfaceFont = typeof interfaceFonts[number];
const fontKey = 'difm.font';

export function readFont(): InterfaceFont {
  const fromUrl = new URLSearchParams(location.search).get('font');
  const stored = fromUrl ?? localStorage.getItem(fontKey);
  return interfaceFonts.find((font) => font === stored) ?? 'inter';
}

export function applyFont(font: InterfaceFont) {
  document.documentElement.dataset['font'] = font;
  localStorage.setItem(fontKey, font);
}

/** Before React mounts: the font, and the OS theme so there is no light flash in dark mode. */
export function applyFirstPaintAppearance() {
  applyFont(readFont());
  const root = document.documentElement;
  if (root.dataset['theme']) return;
  const resolved = window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
  root.dataset['theme'] = resolved;
  root.style.colorScheme = resolved;
}
