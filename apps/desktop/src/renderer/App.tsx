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
import { Dashboard } from './pages/Dashboard.tsx';
import { useAppVersion } from './hooks/use-app-version.ts';
import { useHashRoute } from './hooks/use-hash-route.ts';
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
  const [chatOpen, setChatOpen] = useState(false);
  const openChat = () => setChatOpen(true);
  return (
    <div className="difm-shell">
      <a href="#main-content" className="difm-skip" onClick={(event) => {
        event.preventDefault(); document.getElementById('main-content')?.focus();
      }}>Skip to content</a>
      <Toolbar panels={model.panels} activeId={activeId} version={version} chatOpen={chatOpen}
        onToggleChat={() => setChatOpen(!chatOpen)} theme={theme} onThemeChange={setTheme} />
      <AppTabs panels={tabs} activeId={activeId} homeId={model.defaultPanelId} onClose={closeTab} />
      <div className="difm-workspace">
        <AppSidebar groups={model.groups} activeId={activeId} />
        <main className="difm-main" id="main-content" tabIndex={-1} key={activeId}>
          {activeId === model.defaultPanelId
            ? <Dashboard onOpenChat={openChat} />
            : <WorkspacePage panel={panel} />}
        </main>
        <ChatPanel bridge={bridge?.chat} hidden={!chatOpen} onClose={() => setChatOpen(false)} />
        {!chatOpen && <button className="difm-chat-fab" type="button" title="Open assistant"
          aria-label="Open assistant" onClick={openChat}><Glyph name="sparkling-2-fill" /></button>}
      </div>
    </div>
  );
}

const pages = { plugins: Plugins, 'agent-plugins': AgentPlugins, skills: Skills, integrations: Integrations } as const;

function WorkspacePage({ panel }: { panel: DifmPanel }) {
  const Page = Object.hasOwn(pages, panel.id) ? pages[panel.id as keyof typeof pages] : undefined;
  return Page ? <AdminPresentation><Page /></AdminPresentation> : <PagePlaceholder content={panel.render} description={panel.description} />;
}
