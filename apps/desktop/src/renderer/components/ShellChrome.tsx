import type { ReactNode } from 'react';
import { useT } from '@jini-ai/ui';
import type { NotificationsBridge } from '../../contracts/notifications.ts';
import { NotificationBell } from '../pages/notifications/NotificationBell.tsx';

export { Glyph, IconButton } from './IconButton.tsx';
export const assistantId = 'difm-assistant';
export const chatApprovalNoticeId = 'difm-chat-approval-slot';

export function Toolbar({ version, notifications, keys, themePicker, recording, assistant }: {
  version: string | null; notifications?: NotificationsBridge; keys?: ReactNode; recording?: ReactNode; themePicker: ReactNode; assistant?: ReactNode;
}) {
  const t = useT();
  return (
    <header className="difm-toolbar">
      <span className="difm-toolbar-brand">
        <span className="difm-toolbar-mark" aria-hidden="true">{t('D')}</span>
        <strong>{t('Do It For Me')}</strong>{version && <small>{version}</small>}
      </span>
      <div className="difm-toolbar-actions" role="group" aria-label={t('App controls')}>
        <div id={chatApprovalNoticeId} />
        {recording}
        {assistant}
        {themePicker}
        {keys}
        {notifications && <NotificationBell bridge={notifications} />}
      </div>
    </header>
  );
}
