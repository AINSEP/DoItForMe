import { useState } from 'react';
import { useScrollableTabStrip } from '@jini-ai/ui/tab-strip';
import type { ColorSchemePreference } from '@jini-ai/ui/theme';
import type { DifmPanel } from '../nav/panels.ts';

export function Glyph({ name }: { name: string }) {
  return <i className={`ri-${name}`} aria-hidden="true" />;
}

export function IconButton({ label, icon, onClick, pressed }: {
  label: string; icon: string; onClick?: () => void; pressed?: boolean;
}) {
  return <button type="button" className="difm-icon-button" title={label} aria-label={label}
    aria-pressed={pressed} onClick={onClick}><Glyph name={icon} /></button>;
}

export const THEME_CHOICES = [
  { id: 'system', label: 'System', icon: 'computer-line' },
  { id: 'light', label: 'Light', icon: 'sun-line' },
  { id: 'dark', label: 'Dark', icon: 'moon-line' },
] as const;

function AppearanceMenu({ theme, onThemeChange }: {
  theme: ColorSchemePreference; onThemeChange: (choice: ColorSchemePreference) => void;
}) {
  const [open, setOpen] = useState(false);
  return (
    <div className="difm-appearance" onBlur={(event) => {
      if (!event.currentTarget.contains(event.relatedTarget)) setOpen(false);
    }} onKeyDown={(event) => { if (event.key === 'Escape') setOpen(false); }}>
      <IconButton label="Appearance" icon="contrast-2-line" pressed={open} onClick={() => setOpen(!open)} />
      {open && <div className="difm-appearance-menu" role="group" aria-label="Color scheme">
        {THEME_CHOICES.map(({ id, label, icon }) => (
          <button type="button" key={id} aria-pressed={theme === id} onClick={() => { onThemeChange(id); setOpen(false); }}>
            <Glyph name={icon} />{label}{theme === id && <Glyph name="check-line" />}
          </button>
        ))}
      </div>}
    </div>
  );
}

function ToolbarLink({ panel, active }: { panel: DifmPanel; active: boolean }) {
  return (
    <a className="difm-icon-button" href={`#/${panel.id}`} aria-current={active ? 'page' : undefined}
      title={panel.render.title} aria-label={panel.render.title}>
      <Glyph name={panel.render.toolbarIcon ?? 'apps-line'} />
    </a>
  );
}

export function Toolbar({ panels, activeId, version, chatOpen, onToggleChat, theme, onThemeChange }: {
  panels: readonly DifmPanel[]; activeId: string; version: string | null; chatOpen: boolean;
  onToggleChat: () => void; theme: ColorSchemePreference; onThemeChange: (choice: ColorSchemePreference) => void;
}) {
  const sections = panels.filter((panel) => panel.render.toolbarIcon);
  return (
    <nav className="difm-toolbar" aria-label="App toolbar">
      <span className="difm-toolbar-brand">
        <span className="difm-toolbar-mark" aria-hidden="true">D</span>
        <span><strong>DoItForMe</strong>{version && <small>{version}</small>}</span>
      </span>
      <div className="difm-toolbar-links">
        {sections.map((panel) => <ToolbarLink key={panel.id} panel={panel} active={activeId === panel.id} />)}
      </div>
      <div className="difm-toolbar-links">
        <IconButton label="Assistant" icon="sparkling-2-line" pressed={chatOpen} onClick={onToggleChat} />
        <AppearanceMenu theme={theme} onThemeChange={onThemeChange} />
      </div>
    </nav>
  );
}

function AppTab({ tab, active, tabIndex, onClose }: {
  tab: { id: string; label: string }; active: boolean; tabIndex: number; onClose?: () => void;
}) {
  return (
    <div className={`difm-app-tab${active ? ' is-active' : ''}`}>
      <a href={`#/${tab.id}`} role="tab" aria-selected={active} aria-controls="main-content" tabIndex={tabIndex}>
        {tab.label}
      </a>
      {onClose && <IconButton label={`Close ${tab.label} tab`} icon="close-line" onClick={onClose} />}
    </div>
  );
}

export function AppTabs({ panels, activeId, homeId, onClose }: {
  panels: readonly DifmPanel[]; activeId: string; homeId: string; onClose: (input: { id: string }) => void;
}) {
  const tabs = panels.map(({ id, render }) => ({ id, label: render.title }));
  const strip = useScrollableTabStrip({ activeTab: activeId, tabs }, { activeSelector: '[aria-selected=true]' });
  return (
    <div className="difm-app-tabs" role="tablist" aria-label="Open pages" ref={strip.stripRef}
      onKeyDown={strip.onKeyDown}>
      {tabs.map((tab) => <AppTab key={tab.id} tab={tab} active={tab.id === activeId}
        tabIndex={strip.tabIndex({ tabId: tab.id })} onClose={tab.id === homeId ? undefined : () => onClose({ id: tab.id })} />)}
    </div>
  );
}
