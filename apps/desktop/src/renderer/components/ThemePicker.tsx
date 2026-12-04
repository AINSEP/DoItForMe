import type { DisplaySettings } from '../../contracts/app-data.ts';

export const themeChoices = {
  system: { label: 'System', icon: 'computer-line' },
  light: { label: 'Light', icon: 'sun-line' },
  dark: { label: 'Dark', icon: 'moon-line' },
} as const;
type Theme = DisplaySettings['theme'];
export const themeModes = ['system', 'light', 'dark'] as const satisfies readonly Theme[];
