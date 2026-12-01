import { useState } from 'react';
import { useThemePreference } from '@jini-ai/ui/app-shell';
import type { DifmBridge } from '../contracts/bridge.ts';
import { AppSidebar } from './components/AppSidebar.tsx';
import { AdminPresentation } from './components/AdminPresentation.tsx';
import { ChatPanel } from './components/ChatPanel.tsx';
import { Glyph, Toolbar } from './components/ShellChrome.tsx';
import { PagePlaceholder } from './components/PagePlaceholder.tsx';
import { AgentPlugins } from './pages/AgentPlugins.tsx';
import { Plugins } from './pages/Plugins.tsx';
import { Skills } from './pages/Skills.tsx';
import { Integrations } from './pages/Integrations.tsx';
import { Settings, type SettingsProps } from './pages/Settings.tsx';
import { Playground } from './pages/Playground.tsx';
import { useAppVersion } from './hooks/use-app-version.ts';
import { useAgentInventory } from './hooks/use-agent-inventory.ts';
import { useHashRoute } from './hooks/use-hash-route.ts';
import { useInterfacePreferences } from './hooks/use-interface-preferences.ts';
import { findPanel, type NavModel } from './nav/nav-model.ts';
import { HOME_PANEL_ID, type DifmPanel, type PageContent } from './nav/panels.ts';

export interface AppProps {
  readonly model: NavModel<PageContent>;
  readonly bridge: DifmBridge | undefined;
}

export function App({ model, bridge }: AppProps) {
  const activeId = useHashRoute({ model });
  const panel = findPanel({ model, id: activeId });
  const version = useAppVersion({ bridge });
  const inventory = useAgentInventory({ bridge: bridge?.chat });
  const [theme, setTheme] = useThemePreference({
    storage: localStorage, storageKey: 'difm.theme', defaultPreference: 'system',
    matchMedia: (query) => window.matchMedia(query), root: document.documentElement,
  });
  const presentation = useInterfacePreferences();
  const [dockOpen, setDockOpen] = useState(false);
  const chatPage = activeId === HOME_PANEL_ID;
  const toggleChat = () => setDockOpen(!dockOpen);
  const closeChat = () => setDockOpen(false);
  const expandChat = () => { closeChat(); location.hash = `/${HOME_PANEL_ID}`; };
  return (
    <div className="difm-shell" data-wrap-tabs={presentation.preferences.wrapTabs}>
      <a href="#main-content" className="difm-skip" onClick={(event) => {
        event.preventDefault(); document.getElementById('main-content')?.focus();
      }}>Skip to content</a>
      <Toolbar panels={model.panels} activeId={activeId} version={version} chatOpen={dockOpen}
        onToggleChat={chatPage ? undefined : toggleChat} theme={theme} onThemeChange={setTheme} />
      <div className="difm-workspace">
        <AppSidebar groups={model.groups} activeId={activeId} />
        <main className="difm-main" id="main-content" tabIndex={-1}>
          {!chatPage && <div className="difm-page-content" key={activeId}>
            <WorkspacePage panel={panel} context={{ ...presentation, inventory, canScan: Boolean(bridge?.chat), version, theme, onThemeChange: setTheme }} />
          </div>}
          <ChatPanel bridge={bridge?.chat} inventory={inventory} hidden={!chatPage && !dockOpen}
            dock={chatPage ? undefined : { onClose: closeChat, onExpand: expandChat }} />
        </main>
        {!chatPage && <AssistantButton open={dockOpen} hideWhileOpen={presentation.preferences.hideAssistantButton}
          onToggle={toggleChat} />}
      </div>
    </div>
  );
}

const pages = { plugins: Plugins, 'agent-plugins': AgentPlugins, skills: Skills, integrations: Integrations, settings: Settings, playground: Playground } as const;

function WorkspacePage({ panel, context }: { panel: DifmPanel; context: SettingsProps }) {
  const Page = Object.hasOwn(pages, panel.id) ? pages[panel.id as keyof typeof pages] : undefined;
  return Page ? <AdminPresentation><Page {...context} /></AdminPresentation> : <PagePlaceholder content={panel.render} description={panel.description} />;
}

function AssistantButton({ open, hideWhileOpen, onToggle }: { open: boolean; hideWhileOpen: boolean; onToggle: () => void }) {
  if (open && hideWhileOpen) return null;
  const label = open ? 'Close assistant' : 'Open assistant';
  return <button className="difm-chat-fab" type="button" title={label} aria-label={label}
    aria-expanded={open} onClick={onToggle}><Glyph name={open ? 'close-line' : 'sparkling-2-fill'} /></button>;
}
