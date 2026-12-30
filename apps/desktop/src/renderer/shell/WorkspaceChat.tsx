import { useT } from '@jini-ai/ui';
import '@jini-ai/chat/react/styles/conversation-list.css';
import '@jini-ai/chat/react/styles/reference.css';
import '@jini-ai/admin/shell/components/AssistantDock/dock.css';
import type { ComponentProps, MouseEventHandler, Ref, RefObject } from 'react';
import { PageErrorBoundary, type RecoveryPort } from '../diagnostics/boundaries.tsx';
import { ActionModeBanners } from '../composition/extensions.tsx';
import { ChatPanel } from '../components/ChatPanel.tsx';
import { chatApprovalNoticeId } from '../shared/ShellChrome.tsx';
import type { DifmBridge } from '../../contracts/bridge.ts';

/** Below 760px the dock is an overlay drawer: a click outside it closes it (the CSS hides this above that width). */
function DockBackdrop({ show, close, useTranslate = useT }: { show: boolean; close: () => void; useTranslate?: typeof useT }) {
  const t = useTranslate();
  return show ? <button type="button" className="difm-dock-backdrop" tabIndex={-1} aria-label={t('Close assistant')} onClick={close} /> : null;
}

export interface ChatDockControls {
  assistantButton: RefObject<HTMLButtonElement | null>;
  fabButton: RefObject<HTMLButtonElement | null>;
  dockOpen: boolean;
  toggle: MouseEventHandler<HTMLButtonElement>;
  closeChat: () => void;
  expandChat: () => void;
}

type ChatInput = Omit<ComponentProps<typeof ChatPanel>, 'hidden' | 'drawerHeader' | 'dock'>;

export function WorkspaceChat({ chatPage, dock, drawerOpen, shellBridge, recovery, noticeRef, ...chat }: ChatInput & {
  chatPage: boolean; dock: Pick<ChatDockControls, 'dockOpen' | 'closeChat' | 'expandChat'>;
  drawerOpen: boolean; shellBridge?: DifmBridge; recovery: RecoveryPort; noticeRef: Ref<HTMLDivElement>;
}) {
  const hidden = !chatPage && !dock.dockOpen;
  return <>
    <DockBackdrop show={dock.dockOpen} close={dock.closeChat} />
    <PageErrorBoundary screen={chatPage ? 'chat' : 'assistant'} port={recovery} hidden={hidden}>
      <ChatPanel {...chat} hidden={hidden}
        drawerHeader={drawerOpen && <div className="difm-dock-notices"><ActionModeBanners bridge={shellBridge} /><div id={chatApprovalNoticeId} ref={noticeRef} /></div>}
        dock={chatPage ? undefined : { onClose: dock.closeChat, onExpand: dock.expandChat }} />
    </PageErrorBoundary>
  </>;
}
