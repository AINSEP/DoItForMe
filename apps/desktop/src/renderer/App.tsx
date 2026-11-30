import { useState } from 'react';
import type { DifmBridge } from '../contracts/bridge.ts';
import { AppSidebar } from './components/AppSidebar.tsx';
import { ChatPanel } from './components/ChatPanel.tsx';
import { PagePlaceholder } from './components/PagePlaceholder.tsx';
import { useAppVersion } from './hooks/use-app-version.ts';
import { useHashRoute } from './hooks/use-hash-route.ts';
import { findPanel, type NavModel } from './nav/nav-model.ts';
import type { PageContent } from './nav/panels.ts';

export interface AppProps {
  readonly model: NavModel<PageContent>;
  readonly bridge: DifmBridge | undefined;
}

/** The shell: sidebar, the active page, and the collapsible assistant panel. */
export function App({ model, bridge }: AppProps) {
  const activeId = useHashRoute({ model });
  const version = useAppVersion({ bridge });
  const [chatOpen, setChatOpen] = useState(true);
  const panel = findPanel({ model, id: activeId });

  return (
    <div className="difm-shell">
      <AppSidebar groups={model.groups} activeId={panel.id} version={version} />
      <main className="difm-main">
        <header className="difm-topbar">
          <span className="difm-topbar-title">{panel.render.title}</span>
          {chatOpen ? null : (
            <button type="button" className="difm-button" onClick={() => setChatOpen(true)}>Ask the assistant</button>
          )}
        </header>
        <PagePlaceholder content={panel.render} description={panel.description} />
      </main>
      <ChatPanel bridge={bridge?.chat} hidden={!chatOpen} onClose={() => setChatOpen(false)} />
    </div>
  );
}
