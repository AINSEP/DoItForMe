/**
 * @file DIFM's Jini theme. The palette is data (Jini's AdminTheme), applied through
 * `applyAdminTheme`, exactly like Open Marketing does. `styles/difm-theme.css` adds the
 * Modernist-style `--jini-*` extras (panels, rails, radii) and `styles/themes.css` points DIFM's
 * legacy variable names at `--jini-*`, so there is one source of truth.
 * Jini flips its tokens on `data-color-scheme`; DIFM's theme hook sets `data-theme`, so this file
 * mirrors one onto the other.
 */
import { applyAdminTheme, type AdminTheme } from '@jini-ai/ui/theme';

/** Purple accent in light mode, Bumble-yellow accent in dark mode (owner, Dec 4); white surfaces, black text. Fonts follow `--font-sans` (Inter or Geist, `data-font`). */
export const difmAdminTheme: AdminTheme = {
  name: 'difm',
  fonts: { body: 'var(--font-sans)', heading: 'var(--font-sans)', mono: 'var(--font-mono)' },
  light: {
    primary: '#5b34e5', primaryInk: '#ffffff', bg: '#ffffff', surface: '#f6f6f8', text: '#0e0e11',
    muted: '#5b5b66', border: '#e3e3e8', danger: '#b3261e', success: '#1b6b4e', warning: '#8a5a00',
  },
  dark: {
    primary: '#ffc629', primaryInk: '#0e0e11', bg: '#0a0a0c', surface: '#18181c', text: '#ededf0',
    muted: '#9b9ba5', border: '#212126', danger: '#f4857e', success: '#8fd8b8', warning: '#e8bf68',
  },
  radius: '12px',
  density: 1,
};

export const signatureInitialsFont = '56px cursive';
export const signatureInk = '#17212a';
export const signatureFontStacks = {
  'Great Vibes': '"Great Vibes", cursive',
  Allura: '"Allura", cursive',
  Sacramento: '"Sacramento", cursive',
} as const;

function syncColorScheme({ root }: { root: HTMLElement }) {
  const scheme = root.dataset['theme'] === 'dark' ? 'dark' : 'light';
  if (root.dataset['colorScheme'] !== scheme) root.dataset['colorScheme'] = scheme;
}

/** Apply the theme and keep `data-color-scheme` equal to the resolved `data-theme`. Call once at startup. */
export function installDifmTheme({ root = document.documentElement }: { root?: HTMLElement } = {}) {
  applyAdminTheme({ theme: difmAdminTheme }, { target: root, document });
  syncColorScheme({ root });
  new MutationObserver(() => syncColorScheme({ root })).observe(root, { attributes: true, attributeFilter: ['data-theme'] });
}
