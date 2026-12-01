import { useState } from 'react';
import { useThemePreference } from '@jini-ai/ui/app-shell';
import type { DifmBridge } from '../contracts/bridge.ts';
import { AppSidebar } from './components/AppSidebar.tsx';
import { AdminPresentation } from './components/AdminPresentation.tsx';
import { ChatPanel } from './components/ChatPanel.tsx';
import { AppTabs, Glyph, Toolbar } from './components/ShellChrome.tsx';
import { PagePlaceholder } from './components/PagePlaceholder.tsx';
import { AgentPlugins } from './pages/AgentPlugins.tsx';
import { Plugins } from './pages/Plugins.tsx';
import { Skills } from './pages/Skills.tsx';
import { Integrations } from './pages/Integrations.tsx';
import { Settings, type SettingsProps } from './pages/Settings.tsx';
import { Playground } from './pages/Playground.tsx';
import { Dashboard } from './pages/Dashboard.tsx';
import { useAppVersion } from './hooks/use-app-version.ts';
import { useHashRoute } from './hooks/use-hash-route.ts';
import { useInterfacePreferences } from './hooks/use-interface-preferences.ts';
import { usePageTabs } from './hooks/use-page-tabs.ts';
import { findPanel, type NavModel } from './nav/nav-model.ts';
import type { DifmPanel, PageContent } from './nav/panels.ts';

export interface AppProps {
  readonly model: NavModel<PageContent>;
  readonly bridge: DifmBridge | undefined;
}

export function App({ model, bridge }: AppProps) {
  const activeId = useHashRoute({ model });
  const panel = findPanel({ model, id: activeId });
  const version = useAppVersion({ bridge });
  const { tabs, closeTab } = usePageTabs({ model, activeId });
  const [theme, setTheme] = useThemePreference({
    storage: localStorage, storageKey: 'difm.theme', defaultPreference: 'system',
    matchMedia: (query) => window.matchMedia(query), root: document.documentElement,
  });
  const presentation = useInterfacePreferences();
  const [assistant, setAssistant] = useState<'idle' | 'open' | 'closed'>('idle');
  const chatOpen = assistant === 'open';
  const openChat = () => setAssistant('open');
  const closeChat = () => setAssistant('closed');
  const toggleChat = chatOpen ? closeChat : openChat;
  return (
    <div className="difm-shell" data-wrap-tabs={presentation.preferences.wrapTabs}>
      <a href="#main-content" className="difm-skip" onClick={(event) => {
        event.preventDefault(); document.getElementById('main-content')?.focus();
      }}>Skip to content</a>
      <Toolbar panels={model.panels} activeId={activeId} version={version} chatOpen={chatOpen}
        onToggleChat={toggleChat} theme={theme} onThemeChange={setTheme} />
      <AppTabs panels={tabs} activeId={activeId} homeId={model.defaultPanelId} onClose={closeTab} />
      <div className="difm-workspace">
        <AppSidebar groups={model.groups} activeId={activeId} />
        <main className="difm-main" id="main-content" tabIndex={-1} key={activeId}>
          {activeId === model.defaultPanelId
            ? <Dashboard onOpenChat={openChat} />
            : <WorkspacePage panel={panel} context={{ ...presentation, chatBridge: bridge?.chat, version, theme, onThemeChange: setTheme }} />}
        </main>
        {assistant !== 'idle' && <ChatPanel bridge={bridge?.chat} hidden={!chatOpen} onClose={closeChat} />}
        <AssistantButton open={chatOpen} hideWhileOpen={presentation.preferences.hideAssistantButton}
          onToggle={toggleChat} />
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
