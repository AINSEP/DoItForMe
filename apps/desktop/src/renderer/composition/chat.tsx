import { savePluginSnapshot } from './command-effects.ts';
import type { ChatBridge } from '../../contracts/bridge.ts';
import { browserSession, LinkedText, useAgentPluginExclusions, useAttachmentAccess, useAgentPicker as usePicker, useSessionChats as useSessions } from '@difm/chat/react';
import { openBrowserLink } from '../external-link.ts';

import { lazy, useEffect, useMemo, useState } from 'react';
import { useT } from '@jini-ai/ui';
import { loadMemoryPage, useMemoryView, type MemoryUi } from '@difm/chat/react';
import type { MemoryBridge, ConversationBridge, ChatConversation } from '@difm/contracts';
import { bindChatAttachmentActions, bindChatPluginExclusion, bindChatSelection, bindMemoryMutation, bindSessionHistory, invoke } from '../bridge.ts';
import { IconButton } from '../shared/IconButton.tsx';
import { EmptyState, PageHeading } from '../shared/PageLayout.tsx';
import { useFormats } from '../i18n/index.ts';
import { agentControl } from '../page-publication.ts';
import { sectionsFor } from '@difm/contracts';
import { usePageTab } from '../hooks/use-page-tab.ts';

function useChatTitles(history?: ConversationBridge) {
  const [chats, setChats] = useState<readonly ChatConversation[]>([]);
  useEffect(() => {
    let active = true;
    void history?.list().then((value) => { if (active) setChats(value); })
      .catch((error: unknown) => { if (active && error instanceof Error) setChats([]); });
    return () => { active = false; };
  }, [history]);
  return chats;
}

const readMemorySummary = () => invoke('memory.summary', {});

const ui: MemoryUi = {
  useT, useFormats, useChatTitles, IconButton, EmptyState, PageHeading,
  kindControl: (label) => agentControl('memory-kind', label),
  useMemoryView: ({ bridge }) => useMemoryView({ bridge, readSummary: readMemorySummary, runMutation: bindMemoryMutation(bridge),
    ...usePageTab({ route: 'memory', ids: sectionsFor('memory'), fallback: 'saved' }) }),
};
const Memory = lazy(loadMemoryPage);

export function MemoryPage(props: { bridge?: MemoryBridge; history?: ConversationBridge }) {
  return <Memory {...props} ui={ui} />;
}

export function BoundLinkedText(props: Pick<Parameters<typeof LinkedText>[0], 'text'>) {
  return <LinkedText {...props} openLink={openBrowserLink} />;
}

export function useBoundAttachmentAccess({ bridge, conversationId }: { bridge?: import('@difm/contracts').ChatFilesBridge; conversationId?: string }) {
  const { t, locale } = useFormats();
  const actions = useMemo(() => bridge && bindChatAttachmentActions(bridge), [bridge]);
  return useAttachmentAccess({ bridge: actions, conversationId, t, locale });
}

export function useAgentPicker({ bridge, ...props }: Omit<Parameters<typeof usePicker>[0], 'bridge'> & { bridge: ChatBridge }) {
  const actions = useMemo(() => bindChatSelection(bridge), [bridge]);
  return usePicker({ ...props, bridge: actions });
}

export function useSessionChats({ history, redact }: { history?: ConversationBridge; redact?: ChatBridge['redact'] }) {
  const actions = useMemo(() => history && bindSessionHistory(history), [history]);
  return useSessions({ history: actions, redact, deps: browserSession });
}

export function useBoundPluginExclusions({ bridge, messages }: {
  bridge?: ChatBridge; messages: Parameters<typeof useAgentPluginExclusions>[0]['messages'];
}) {
  useAgentPluginExclusions({ exclude: bindChatPluginExclusion(bridge), messages, saveSnapshot: savePluginSnapshot });
}
