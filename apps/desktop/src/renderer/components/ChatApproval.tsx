import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { useT } from '@jini-ai/ui';
import { chatApprovalHref, type ApprovalNotice } from '../../contracts/chat-approval.ts';
import type { ChatBridge } from '../../contracts/bridge.ts';
import { Glyph } from '../shared/IconButton.tsx';

export function ChatApprovalNotice({ approvals, visibleConversation, slot }: {
  approvals: ChatBridge['approvals']; visibleConversation?: string; slot: HTMLElement | null;
}) {
  const t = useT();
  const [pending, setPending] = useState<ApprovalNotice | null>(null);
  useEffect(() => {
    if (!approvals) return;
    let active = true;
    let sequence = 0;
    const refresh = () => {
      const request = ++sequence;
      void approvals.readPending().then((value) => {
        if (active && request === sequence) setPending(value);
      }).catch(() => {});
    };
    const off = approvals.onChanged({ listener: refresh });
    refresh();
    return () => { active = false; off(); };
  }, [approvals]);
  if (!pending || pending.conversationId === visibleConversation || !slot) return null;
  return createPortal(<div className="difm-chat-approval-notice" role="status">
    <a className="difm-button" href={chatApprovalHref(pending)} title={t('Open the approval in chat')}>
      <Glyph name="chat-3-line" />{t('Approval waiting in chat')}
    </a>
  </div>, slot);
}
