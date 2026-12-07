import { useId, useRef, useState } from 'react';
import { useT } from '@jini-ai/ui';
import type { DisplaySettings } from '../../contracts/app-data.ts';
import { Glyph, IconButton } from '../shared/IconButton.tsx';
import { locales } from '../i18n/locales.ts';
import { themeChoices, themeModes } from './ThemePicker.tsx';

const fonts = { inter: 'Inter', geist: 'Geist' } as const satisfies Record<DisplaySettings['font'], string>;

/**
 * Quick settings next to the notification bell: color scheme, interface font and a link to every
 * setting. Each choice saves through `settings.set`, the same command the assistant uses, so the
 * assistant can change all of these too.
 */
export function SettingsMenu({ theme, font, locale, onThemeChange, onFontChange, onLocaleChange }: {
  theme: DisplaySettings['theme']; font: DisplaySettings['font']; locale: DisplaySettings['locale'];
  onThemeChange: (theme: DisplaySettings['theme']) => void; onFontChange: (font: DisplaySettings['font']) => void;
  onLocaleChange: (locale: DisplaySettings['locale']) => void;
}) {
  const t = useT();
  const [open, setOpen] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  const panelId = useId();
  const dismiss = () => { setOpen(false); trigger.current?.focus(); };
  return <div className="difm-settings-menu" onBlur={(event) => {
    if (!event.currentTarget.contains(event.relatedTarget)) setOpen(false);
  }} onKeyDown={(event) => { if (event.key === 'Escape' && open) { event.stopPropagation(); dismiss(); } }}>
    <IconButton ref={trigger} label={t('Settings')} icon="settings-3-line" aria-expanded={open}
      aria-controls={open ? panelId : undefined} onClick={() => setOpen(!open)} />
    {open && <section className="difm-settings-popover" id={panelId} aria-label={t('Quick settings')}>
      <header><h2>{t('Settings')}</h2><IconButton icon="close-line" label={t('Close settings')} onClick={dismiss} /></header>
      <div className="difm-settings-row">
        <span id={`${panelId}-theme`}>{t('Color scheme')}</span>
        <div className="jini-seg-control" role="group" aria-labelledby={`${panelId}-theme`}>
          {themeModes.map((mode) => <button key={mode} type="button" className="jini-seg-btn" aria-pressed={mode === theme} onClick={() => onThemeChange(mode)}>
            <Glyph name={themeChoices[mode].icon} size={14} />{t(themeChoices[mode].label)}
          </button>)}
        </div>
      </div>
      <div className="difm-settings-row">
        <span id={`${panelId}-font`}>{t('Interface font')}</span>
        <div className="jini-seg-control" role="group" aria-labelledby={`${panelId}-font`}>
          {(Object.keys(fonts) as DisplaySettings['font'][]).map((name) => <button key={name} type="button" className="jini-seg-btn"
            aria-pressed={name === font} onClick={() => onFontChange(name)}>{fonts[name]}</button>)}
        </div>
      </div>
      <div className="difm-settings-row">
        <span id={`${panelId}-language`}>{t('Language')}</span>
        <div className="jini-seg-control" role="group" aria-labelledby={`${panelId}-language`}>
          {(['system', 'en', 'es'] as const).map((code) => <button key={code} type="button" className="jini-seg-btn"
            aria-pressed={code === locale} onClick={() => onLocaleChange(code)}>{code === 'system' ? t('System') : locales[code]}</button>)}
        </div>
      </div>
      <a className="difm-settings-all" href="#/settings" onClick={() => setOpen(false)}>
        {t('All settings')}<Glyph name="arrow-right-s-line" size={16} />
      </a>
    </section>}
  </div>;
}
