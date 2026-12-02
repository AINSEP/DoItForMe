import { useId, useRef } from 'react';
import { useT } from '@jini-ai/ui';
import type { DisplaySettings } from '../../contracts/app-data.ts';
import { Glyph, IconButton } from './IconButton.tsx';

export const themeChoices = {
  system: { label: 'System', icon: 'computer-line' },
  light: { label: 'Light', icon: 'sun-line' },
  dark: { label: 'Dark', icon: 'moon-line' },
} as const;
type Theme = DisplaySettings['theme'];
export const themeModes = ['system', 'light', 'dark'] as const satisfies readonly Theme[];

export function ThemePicker({ theme, onChange }: { theme: Theme; onChange: (theme: Theme) => void }) {
  const t = useT();
  const id = useId();
  const panel = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const label = t('Color scheme');
  const select = (choice: Theme) => {
    onChange(choice);
    panel.current?.hidePopover();
    trigger.current?.focus();
  };
  return <>
    <IconButton ref={trigger} label={label} icon={themeChoices[theme].icon} popoverTarget={id} />
    <div ref={panel} id={id} popover="auto" role="group" aria-label={label} className="difm-theme-picker">
      {themeModes.map((choice) => {
        const { label, icon } = themeChoices[choice];
        return <button key={choice} type="button" className="difm-button" aria-pressed={choice === theme}
          onClick={() => select(choice)}><Glyph name={icon} />{t(label)}</button>;
      })}
    </div>
  </>;
}
