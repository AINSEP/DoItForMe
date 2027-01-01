import { useEffect, useRef, useState } from 'react';
import type { ConversationBridge } from '@difm/contracts';
import type { useSessionChats } from './use-session-chats.js';
import { PastChats, type HistoryUi } from './PastChats.js';

const panelId = 'difm-dock-past-chats';

function useDismiss({ open, close, root }: { open: boolean; close: (restoreFocus?: boolean) => void; root: React.RefObject<HTMLDivElement | null> }) {
  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || event.defaultPrevented) return;
      event.preventDefault();
      close(true);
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
export function DockPastChats({ session, busy, search, ui, useDismissHook = useDismiss }: {
  ui: HistoryUi; useDismissHook?: typeof useDismiss;
  session: ReturnType<typeof useSessionChats>; busy: boolean; search?: ConversationBridge['search'];
}) {
  const { useT, IconButton } = ui;
  const t = useT();
  const [open, setOpen] = useState(false);
  const [confirmingTrash, setConfirmingTrash] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const close = useRef((restoreFocus = false) => {
    setOpen(false);
    if (restoreFocus) trigger.current?.focus();
  }).current;
  // The confirmation is portaled outside the dock. Let it handle dismissal while it is open.
  useDismissHook({ open: open && !confirmingTrash, close, root });
  return <div className="difm-dock-past-chats" ref={root}>
    <IconButton ref={trigger} label={t('Past chats')} icon="chat-history-line" aria-expanded={open} aria-controls={panelId}
      onClick={() => setOpen((current) => !current)} />
    {open && <div className="difm-dock-past-chats-panel" id={panelId} role="dialog" aria-label={t('Past chats')} data-menu-panel="">
      <PastChats ui={ui} session={session} busy={busy} search={search} onOpened={close} onTrashConfirmationChange={setConfirmingTrash}
        closeControl={<IconButton label={t('Hide conversations')} icon="close-line" onClick={() => close(true)} />} />
    </div>}
  </div>;
}
