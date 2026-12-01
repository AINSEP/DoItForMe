import { useMemo, useState } from 'react';
import { ChatSurfacesProvider, type ChatSurfaces, type ComposerDiscoverySelection } from '@jini-ai/chat/react';
import { ChatPane, type ChatPaneActivity, type ChatPaneRunContextInput } from '@jini-ai/chat/react/chat-pane';
import type { ChatBridge } from '../../contracts/bridge.ts';
import { createChatTransport } from '../chat-transport.ts';
import { useAgentPicker } from '../hooks/use-agent-picker.ts';
import { useSessionChats } from '../hooks/use-session-chats.ts';
import { AssistantHeader, type DockControls } from './AssistantHeader.tsx';
import { IconButton } from './ShellChrome.tsx';
import './chat-agent-picker.css';

const textOnlySurfaces: ChatSurfaces = {
  mcpUi: { Host: () => null },
  interactiveUi: { defaultRegistry: { list: () => [], resolveById: () => null } },
  a2ui: { catalogFromRegistry: ({ catalogId }) => ({ catalogId, components: new Map(), functions: new Map() }) },
  page: { getModelContext: () => undefined },
};

const discovery = [
  { id: 'files', label: 'Files', items: [{ id: 'attach', label: 'Attach files' }] },
  { id: 'addons', label: 'Add-ons', items: [{ id: 'skills', label: 'Browse skills' }, { id: 'integrations', label: 'Browse integrations' }] },
];

function agentRunContext({ selection }: ChatPaneRunContextInput) {
  return { model: selection.model, reasoning: selection.reasoning };
}

function AssistantChat({ bridge, dock }: { bridge: ChatBridge; dock: DockControls }) {
  const transport = useMemo(() => createChatTransport({ bridge }), [bridge]);
  const { selection, changeSelection, runtimeAccess, saveError } = useAgentPicker({ bridge });
  const session = useSessionChats();
  const [activity, setActivity] = useState<ChatPaneActivity>('ready');
  const [attachmentNotice, setAttachmentNotice] = useState(false);
  const busy = activity === 'queued' || activity === 'streaming';
  const showAttachmentNotice = () => setAttachmentNotice(true);

  function selectContext({ item }: ComposerDiscoverySelection) {
    if (item.id === 'attach') showAttachmentNotice();
    else location.hash = `/${item.id}`;
  }

  if (!selection) return <p className="difm-chat-note" role="status">Loading agent selection…</p>;

  return (
    <ChatSurfacesProvider surfaces={textOnlySurfaces}>
      <ChatPane key={session.active.id} transport={transport} runtimeAccess={runtimeAccess}
        initialMessages={session.active.messages} onMessagesChange={session.setMessages} onActivityChange={setActivity}
        agentHandle="difm-assistant" selection={selection} onSelectionChange={changeSelection} runContext={agentRunContext}
        workingDirectoryControlPlacement="none"
        agentPluginsMode="off" toolCallDisplay="hidden" showUsageLine={false}
        header={<AssistantHeader {...dock} session={session} busy={busy} />}
        placeholder="Ask the assistant to do something…"
        emptyState={<p className="difm-chat-note">Hello! Ask me to help with a task.</p>}
        composerSlots={{ discoveryGroups: discovery, onDiscoverySelect: selectContext, footerLeadingAccessory:
          <IconButton label="Attach files" icon="attachment-2" onClick={showAttachmentNotice} /> }}
        footer={<>
          {saveError && <p className="difm-chat-note" role="status">Could not save your agent selection.</p>}
          {attachmentNotice && <div className="difm-chat-attachment-notice" role="status">
            This assistant accepts text only.
            <IconButton label="Dismiss attachment notice" icon="close-line" onClick={() => setAttachmentNotice(false)} />
          </div>}
        </>}
      />
    </ChatSurfacesProvider>
  );
}

export function ChatPanel({ bridge, hidden, onClose }: { bridge: ChatBridge | undefined; hidden: boolean; onClose: () => void }) {
  const [expanded, setExpanded] = useState(false);
  const dock = { expanded, onClose, onExpand: () => setExpanded(!expanded) };
  return (
    <aside className="difm-chat" aria-label="Assistant" hidden={hidden} data-expanded={expanded}>
      {bridge ? <AssistantChat bridge={bridge} dock={dock} /> : <>
        <header className="difm-chat-head"><strong>Assistant</strong>
          <IconButton label="Close assistant" icon="close-line" onClick={onClose} /></header>
        <p className="difm-chat-note">Open DoItForMe in Electron to chat.</p>
      </>}
    </aside>
  );
}
