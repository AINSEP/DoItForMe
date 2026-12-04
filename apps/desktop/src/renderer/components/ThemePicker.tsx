import { useSidebar } from '@jini-ai/admin/react';
import { useT } from '@jini-ai/ui';
import type { DisplaySettings } from '../../contracts/app-data.ts';
import { Glyph } from './IconButton.tsx';

export const themeChoices = {
  system: { label: 'System', icon: 'computer-line' },
  light: { label: 'Light', icon: 'sun-line' },
  dark: { label: 'Dark', icon: 'moon-line' },
} as const;
type Theme = DisplaySettings['theme'];
export const themeModes = ['system', 'light', 'dark'] as const satisfies readonly Theme[];

/**
 * System / Light / Dark in the sidebar's bottom options. A three-way segmented control while the
 * sidebar is open; in the narrow rail it is one button that steps to the next mode.
 */
export function SidebarThemeToggle({ theme, onChange }: { theme: Theme; onChange: (theme: Theme) => void }) {
  const t = useT();
  const { collapsed } = useSidebar();
  const label = t('Color scheme');
  if (collapsed) {
    const next = themeModes[(themeModes.indexOf(theme) + 1) % themeModes.length] ?? 'system';
    return <button type="button" className="difm-theme-cycle" aria-label={`${label}: ${t(themeChoices[theme].label)}`}
      title={`${label}: ${t(themeChoices[theme].label)}`} onClick={() => onChange(next)}>
      <Glyph name={themeChoices[theme].icon} size={16} />
    </button>;
  }
  return <div className="difm-theme-toggle" role="group" aria-label={label}>
    {themeModes.map((mode) => {
      const { label: name, icon } = themeChoices[mode];
      return <button key={mode} type="button" aria-pressed={mode === theme} aria-label={t(name)} title={t(name)}
        onClick={() => onChange(mode)}><Glyph name={icon} size={16} /></button>;
    })}
  </div>;
}
