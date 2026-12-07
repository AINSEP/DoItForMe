import { lazy, useEffect, useState } from 'react';
import { useT } from '@jini-ai/ui';
import { loadMemoryPage, useMemoryView, type MemoryUi } from '@difm/chat/react';
import type { MemoryBridge, ConversationBridge, ChatConversation } from '@difm/contracts';
import { bindMemoryMutation } from '../bridge.ts';
import { IconButton } from '../shared/IconButton.tsx';
import { EmptyState, PageHeading } from '../shared/PageLayout.tsx';
import { useFormats } from '../i18n/index.ts';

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

const ui: MemoryUi = {
  useT, useFormats, useChatTitles, IconButton, EmptyState, PageHeading,
  useMemoryView: ({ bridge }) => useMemoryView({ bridge, runMutation: bindMemoryMutation(bridge) }),
};
const Memory = lazy(loadMemoryPage);

export function MemoryPage(props: { bridge?: MemoryBridge; history?: ConversationBridge }) {
  return <Memory {...props} ui={ui} />;
}
