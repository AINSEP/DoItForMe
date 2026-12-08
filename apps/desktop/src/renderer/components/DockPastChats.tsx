import { useT } from '@jini-ai/ui';
import { useEffect, useRef, useState } from 'react';
import type { ConversationBridge } from '../../contracts/bridge.ts';
import type { useSessionChats } from '../hooks/use-session-chats.ts';
import { PastChats } from './PastChats.tsx';
import { IconButton } from '../shared/IconButton.tsx';

const panelId = 'difm-dock-past-chats';

function useDismiss({ open, close, root }: { open: boolean; close: () => void; root: React.RefObject<HTMLDivElement | null> }) {
  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || event.defaultPrevented) return;
      event.preventDefault();
      close();
    };
    const onPointer = (event: PointerEvent) => {
      if (!root.current?.contains(event.target as Node)) close();
    };
    document.addEventListener('keydown', onKey);
    document.addEventListener('pointerdown', onPointer);
    return () => {
      document.removeEventListener('keydown', onKey);
      document.removeEventListener('pointerdown', onPointer);
    };
  }, [open, close, root]);
}

/** Past chats for the docked assistant: a popover with the same list the Chat page shows. */
export function DockPastChats({ session, busy, search }: {
  session: ReturnType<typeof useSessionChats>; busy: boolean; search?: ConversationBridge['search'];
}) {
  const t = useT();
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const close = useRef(() => setOpen(false)).current;
  useDismiss({ open, close, root });
  return <div className="difm-dock-past-chats" ref={root}>
    <IconButton ref={trigger} label={t('Past chats')} icon="chat-history-line" aria-expanded={open} aria-controls={panelId}
      onClick={() => setOpen((current) => !current)} />
    {open && /* eslint-disable-next-line difm/dialog-close -- PastChats renders its header X whenever onClose is provided. */
    <div className="difm-dock-past-chats-panel" id={panelId} role="dialog" aria-label={t('Past chats')} data-menu-panel="">
      <PastChats session={session} busy={busy} search={search} onOpened={close} onClose={() => {
        close();
        trigger.current?.focus();
      }} />
    </div>}
  </div>;
}
