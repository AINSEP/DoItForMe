import { useMemo } from 'react';
import { ChatSurfacesProvider, type ChatSurfaces } from '@jini-ai/chat/react';
import { ChatPane } from '@jini-ai/chat/react/chat-pane';
import { CODEX_AGENT_ID, type ChatBridge } from '../../contracts/bridge.ts';
import { createChatTransport } from '../chat-transport.ts';

// ChatPane reads this context even with agent control off. No rich surfaces are registered.
const textOnlySurfaces: ChatSurfaces = {
  mcpUi: { Host: () => null },
  interactiveUi: { defaultRegistry: { list: () => [], resolveById: () => null } },
  a2ui: { catalogFromRegistry: ({ catalogId }) => ({ catalogId, components: new Map(), functions: new Map() }) },
  page: { getModelContext: () => undefined },
};

function CodexChat({ bridge }: { bridge: ChatBridge }) {
  const transport = useMemo(() => createChatTransport({ bridge }), [bridge]);
  const runtimeAccess = useMemo(() => ({
    listAgents: () => bridge.listAgents({ rescan: false }),
    rescanAgents: () => bridge.listAgents({ rescan: true }),
    daemonOnline: async () => true,
  }), [bridge]);
  return (
    <ChatSurfacesProvider surfaces={textOnlySurfaces}>
      <ChatPane
        variant="embed"
        transport={transport}
        runtimeAccess={runtimeAccess}
        initialSelection={{ agentId: CODEX_AGENT_ID }}
        workingDirectoryControlPlacement="none"
        agentPluginsMode="off"
        toolCallDisplay="hidden"
        showUsageLine={false}
        header={false}
        placeholder="Ask Codex…"
        emptyState={<p className="difm-chat-note">Send a message to Codex.</p>}
      />
    </ChatSurfacesProvider>
  );
}

export function ChatPanel({ bridge, hidden, onClose }: { bridge: ChatBridge | undefined; hidden: boolean; onClose: () => void }) {
  return (
    <aside className="difm-chat" aria-label="Assistant" hidden={hidden}>
      <header className="difm-chat-head">
        <span>Assistant · Codex</span>
        <button type="button" className="difm-icon-button" onClick={onClose} aria-label="Hide assistant">
          <svg viewBox="0 0 18 18" fill="none" stroke="currentColor" strokeWidth={1.5} aria-hidden="true">
            <path d="M5 5l8 8M13 5l-8 8" strokeLinecap="round" />
          </svg>
        </button>
      </header>
      {bridge ? <CodexChat bridge={bridge} /> : <p className="difm-chat-note">Open DoItForMe in Electron to chat.</p>}
    </aside>
  );
}
