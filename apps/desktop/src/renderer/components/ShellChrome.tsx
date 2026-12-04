import type { ReactNode } from 'react';
import { useT } from '@jini-ai/ui';
import type { NotificationsBridge } from '../../contracts/notifications.ts';
import { NotificationBell } from '../pages/notifications/NotificationBell.tsx';

export { Glyph, IconButton } from './IconButton.tsx';
export const assistantId = 'difm-assistant';
export const chatApprovalNoticeId = 'difm-chat-approval-slot';

export function Toolbar({ version, notifications, keys, recording, assistant, settings }: {
  version: string | null; notifications?: NotificationsBridge; keys?: ReactNode; recording?: ReactNode; assistant?: ReactNode; settings?: ReactNode;
}) {
  const t = useT();
  return (
    <header className="difm-toolbar">
      <span className="difm-toolbar-brand">
        <img className="difm-toolbar-mark" src="./logo-mark.svg" alt="" aria-hidden="true" width="28" height="28" />
        <strong>{t('Do It For Me')}</strong>{version && <small>{version}</small>}
      </span>
      <div className="difm-toolbar-actions" role="group" aria-label={t('App controls')}>
        <div id={chatApprovalNoticeId} />
        {recording}
        {assistant}
        {keys}
        {settings}
        {notifications && <NotificationBell bridge={notifications} />}
      </div>
    </header>
  );
}
