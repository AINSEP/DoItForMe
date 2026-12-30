import { operationError } from '@difm/contracts';
import type { UpdateCheck } from '@difm/contracts/renderer-command';
import { invoke } from '../bridge.ts';
import { MemoryMenuEntry, MemoryUsage } from '@difm/admin/react';
import { adminUi } from '../composition/admin-ui.ts';
import { useAppMemory } from '../composition/admin-memory.ts';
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
export function SettingsMenu({ theme, font, locale, onThemeChange, onFontChange, onLocaleChange, useTranslate = useT, useMemory = useAppMemory, run = invoke }: {
  theme: DisplaySettings['theme']; font: DisplaySettings['font']; locale: DisplaySettings['locale'];
  onThemeChange: (theme: DisplaySettings['theme']) => void; onFontChange: (font: DisplaySettings['font']) => void;
  useTranslate?: typeof useT; useMemory?: typeof useAppMemory; run?: typeof invoke;
  onLocaleChange: (locale: DisplaySettings['locale']) => void;
}) {
  const t = useTranslate();
  const [open, setOpen] = useState(false);
  const [memoryOpen, setMemoryOpen] = useState(false);
  const memory = useMemory({ enabled: open || memoryOpen, panelOpen: memoryOpen });
  const trigger = useRef<HTMLButtonElement>(null);
  const panelId = useId();
  const dismiss = () => { setOpen(false); trigger.current?.focus(); };
  const openMemory = () => { dismiss(); setMemoryOpen(true); };
  return <><div className="difm-settings-menu" onBlur={(event) => {
    if (!event.currentTarget.contains(event.relatedTarget)) setOpen(false);
  }} onKeyDown={(event) => { if (event.key === 'Escape' && open) { event.stopPropagation(); dismiss(); } }}>
    <IconButton ref={trigger} label={t('Settings')} icon="settings-3-line" aria-expanded={open}
      aria-controls={open ? panelId : undefined} onClick={() => setOpen(!open)} />
    {open && <section className="difm-settings-popover" role="dialog" id={panelId} aria-label={t('Quick settings')}>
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
      <MenuLanguage ui={adminUi} panelId={panelId} locale={locale} onLocaleChange={onLocaleChange} />
      <MemoryMenuEntry ui={adminUi} snapshot={memory} open={openMemory} />
      <UpdateMenuEntry t={t} run={run} />
      <a className="difm-settings-all" href="#/settings" onClick={() => setOpen(false)}>
        {t('All settings')}<Glyph name="arrow-right-s-line" size={16} />
      </a>
    </section>}
  </div>
    {memoryOpen && <MemoryUsage ui={adminUi} snapshot={memory} close={() => { setMemoryOpen(false); trigger.current?.focus(); }} />}
  </>;
}

function UpdateMenuEntry({ t, run }: { t: ReturnType<typeof useT>; run: typeof invoke }) {
  const [checking, setChecking] = useState(false);
  const [result, setResult] = useState<UpdateCheck | { problem: string }>();
  const showProblem = (error: unknown) => setResult({ problem: operationError({ error, fallback: updateProblems.unavailable }) });
  const check = async () => {
    if (checking) return;
    setChecking(true);
    setResult(undefined);
    try { setResult(await run('app.checkUpdates', {})); }
    catch (error) { showProblem(error); }
    finally { setChecking(false); }
  };
  const openRelease = () => {
    void run('chat.openPublicLink', { url: 'https://github.com/AINSEP/DoItForMe/releases/latest' })
      .catch(showProblem);
  };
  return <div className="difm-settings-update">
    <button className="difm-settings-all" type="button" aria-disabled={checking} onClick={() => void check()}>
      {checking ? t('Checking for updates…') : t('Check for updates')}<Glyph name="refresh-line" size={16} />
    </button>
    <div role="status">{result && <UpdateResult t={t} result={result} open={openRelease} />}</div>
  </div>;
}

const updateProblems = {
  unpublished: 'No releases have been published yet.',
  limited: 'GitHub is limiting requests. Try again later.',
  unavailable: 'Could not reach the release page. Try again later.',
} as const;

function UpdateResult({ t, result, open }: { t: ReturnType<typeof useT>; result: UpdateCheck | { problem: string }; open: () => void }) {
  if ('problem' in result) return <>{t(result.problem)}</>;
  if (result.status === 'current') return <>{t('Version {version} is up to date.', { version: result.installed })}</>;
  if (result.status !== 'available') return <>{t(updateProblems[result.status])}</>;
  return <button type="button" className="jini-btn" onClick={open}>{t('View version {version} on GitHub', { version: result.latest! })}</button>;
}

function MenuLanguage({ ui, panelId, locale, onLocaleChange }: {
  ui: import('@difm/admin/react').AdminUi; panelId: string; locale: DisplaySettings['locale']; onLocaleChange: (locale: DisplaySettings['locale']) => void;
}) {
  const t = ui.useT();
  return <div className="difm-settings-row">
        <span id={`${panelId}-language`}>{t('Language')}</span>
        <div className="jini-seg-control" role="group" aria-labelledby={`${panelId}-language`}>
          {(['system', 'en', 'es'] as const).map((code) => <button key={code} type="button" className="jini-seg-btn"
            aria-pressed={code === locale} onClick={() => onLocaleChange(code)}>{code === 'system' ? t('System') : locales[code]}</button>)}
        </div>
      </div>;
}
