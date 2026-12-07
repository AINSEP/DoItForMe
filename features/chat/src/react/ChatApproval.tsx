import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import type { I18nContextValue } from '@jini-ai/ui';
import { chatApprovalHref, type ApprovalNotice } from '@difm/contracts';
import type { ChatApprovalNoticePort } from '@difm/contracts';
import type { ComponentType } from 'react';

export function ChatApprovalNotice({ approvals, visibleConversation, slot, Glyph, useTranslate }: {
  approvals?: ChatApprovalNoticePort; Glyph: ComponentType<{ name: string }>; useTranslate: () => I18nContextValue['t']; visibleConversation?: string; slot: HTMLElement | null;
}) {
  const t = useTranslate();
  const [pending, setPending] = useState<ApprovalNotice | null>(null);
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
  if (!pending || pending.conversationId === visibleConversation || !slot) return null;
  return createPortal(<div className="difm-chat-approval-notice" role="status">
    <a className="difm-button" href={chatApprovalHref(pending)} title={t('Open the approval in chat')}>
      <Glyph name="chat-3-line" />{t('Approval waiting in chat')}
    </a>
  </div>, slot);
}
