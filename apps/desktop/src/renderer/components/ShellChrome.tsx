import type { ReactNode, RefObject } from 'react';
import { useT } from '@jini-ai/ui';
import type { NotificationsBridge } from '../../contracts/notifications.ts';
import { NotificationBell } from '../pages/notifications/NotificationBell.tsx';
import { IconButton } from './IconButton.tsx';

export { Glyph, IconButton } from './IconButton.tsx';
export const assistantId = 'difm-assistant';

export function Toolbar({ version, assistant, notifications, keys }: {
  version: string | null; assistant?: { open: boolean; onToggle: () => void; buttonRef: RefObject<HTMLButtonElement | null> };
  notifications?: NotificationsBridge;
  keys?: ReactNode;
}) {
  const t = useT();
  return (
    <header className="difm-toolbar">
      <span className="difm-toolbar-brand">
        <span className="difm-toolbar-mark" aria-hidden="true">{t('D')}</span>
        <strong>{t('Do It For Me')}</strong>{version && <small>{version}</small>}
      </span>
      {(assistant || notifications || keys) && <div className="difm-toolbar-actions" role="group" aria-label={t('App controls')}>
        {assistant && <IconButton ref={assistant.buttonRef} label={t(assistant.open ? 'Close assistant' : 'Open assistant')}
          icon={assistant.open ? 'close-line' : 'sparkling-2-line'} aria-expanded={assistant.open} aria-controls={assistantId}
          onClick={assistant.onToggle} />}
        {keys}
        {notifications && <NotificationBell bridge={notifications} />}
      </div>}
    </header>
  );
}
