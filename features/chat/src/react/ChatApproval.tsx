import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import type { I18nContextValue } from '@jini-ai/ui';
import { chatApprovalHref, type PendingApproval } from '@difm/contracts';
import type { ChatApprovalNoticePort } from '@difm/contracts';
import type { ComponentType } from 'react';

function waitingElsewhere(pending: PendingApproval | null, visibleConversation?: string) {
  return (pending ? pending.waiting ?? [pending] : []).filter((notice) => notice.conversationId !== visibleConversation);
}

export function ChatApprovalNotice({ approvals, visibleConversation, slot, Glyph, useTranslate }: {
  approvals?: ChatApprovalNoticePort; Glyph: ComponentType<{ name: string }>; useTranslate: () => I18nContextValue['t']; visibleConversation?: string; slot: HTMLElement | null;
}) {
  const t = useTranslate();
  const [pending, setPending] = useState<PendingApproval | null>(null);
  useEffect(() => {
    if (!approvals) return;
    let active = true;
    let sequence = 0;
    const refresh = () => {
      const request = ++sequence;
      void approvals.readPending().then((value) => {
        if (active && request === sequence) setPending(value);
      }, (error: unknown) => { if (active && request === sequence && error instanceof Error) setPending(null); });
    };
    const off = approvals.onChanged({ listener: refresh });
    refresh();
    return () => { active = false; off(); };
  }, [approvals]);
  const others = waitingElsewhere(pending, visibleConversation);
  const first = others[0];
  if (!first || !slot) return null;
  return createPortal(<div className="difm-chat-approval-notice" role="status">
    <a className="difm-button" href={chatApprovalHref(first)} title={t('Open the approval in chat')}>
      <Glyph name="chat-3-line" />{others.length > 1 ? t('{count} approvals waiting in other chats', { count: others.length }) : t('Approval waiting in chat')}
    </a>
  </div>, slot);
}
