import { useCallback, useEffect, useSyncExternalStore, type ReactNode, type Ref } from 'react';
import { useT } from '@jini-ai/ui';
import type { PageHistoryDirection } from '../../contracts/commands.ts';
import type { NotificationsBridge } from '../../contracts/notifications.ts';
import { invoke } from '../bridge.ts';
import { readPageHistory, stepPageHistory, subscribePageHistory } from '../page-history.ts';
import { NotificationBell } from '../pages/notifications/NotificationBell.tsx';
import { hasWorkspaceModal } from './workspace-overlay-focus.ts';
import { Glyph } from './IconButton.tsx';

export { Glyph, IconButton } from './IconButton.tsx';
export const assistantId = 'difm-assistant';
export const chatApprovalNoticeId = 'difm-chat-approval-slot';

export function SidebarBrand({ version }: { version: string | null }) {
  const t = useT();
  return <div className="difm-sidebar-brand" title={[t('Do It For Me'), version].filter(Boolean).join(' ')}>
    <img src="./logo-mark.svg" alt="" width="28" height="28" />
    <span><strong>{t('Do It For Me')}</strong>{version && <small>{version}</small>}</span>
  </div>;
}

const isMac = /Mac|iPhone|iPad/u.test(navigator.platform);
const getCanGoBack = () => readPageHistory().canGoBack;
const getCanGoForward = () => readPageHistory().canGoForward;

function historyShortcut(event: KeyboardEvent): PageHistoryDirection | undefined {
  if (event.defaultPrevented || event.shiftKey || event.altKey || !(isMac ? event.metaKey : event.ctrlKey)) return;
  if (event.key === '[') return 'back';
  if (event.key === ']') return 'forward';
}

function PageHistoryButtons({ commandBridge }: { commandBridge: boolean }) {
  const t = useT();
  const canGoBack = useSyncExternalStore(subscribePageHistory, getCanGoBack);
  const canGoForward = useSyncExternalStore(subscribePageHistory, getCanGoForward);
  const step = useCallback((direction: PageHistoryDirection) => {
    if (commandBridge) void invoke(direction === 'back' ? 'navigation.back' : 'navigation.forward', {}).catch(() => {});
    else stepPageHistory(direction);
  }, [commandBridge]);
  useEffect(() => {
    const shortcut = (event: KeyboardEvent) => {
      const direction = historyShortcut(event);
      if (!direction || hasWorkspaceModal()) return;
      event.preventDefault();
      if (event.repeat) return;
      const available = readPageHistory();
      if (direction === 'back' ? available.canGoBack : available.canGoForward) step(direction);
    };
    window.addEventListener('keydown', shortcut);
    return () => window.removeEventListener('keydown', shortcut);
  }, [step]);
  return <div className="difm-page-history" role="group" aria-label={t('Page history')}>
    {([
      ['back', 'Go back', '[', 'arrow-left-s-line', canGoBack],
      ['forward', 'Go forward', ']', 'arrow-right-s-line', canGoForward],
    ] as const).map(([direction, label, key, icon, available]) => <button key={direction} type="button" className="difm-icon-button"
      aria-label={t(label)} title={`${t(label)} (${isMac ? '⌘' : 'Ctrl+'}${key})`} aria-keyshortcuts={`${isMac ? 'Meta' : 'Control'}+${key}`}
      disabled={!available} onClick={() => step(direction)}><Glyph name={icon} size={16} /></button>)}
  </div>;
}

export function PageBar({ notifications, keys, assistant, settings, approvalSlot, commandBridge }: {
  notifications?: NotificationsBridge; keys?: ReactNode; assistant?: ReactNode; settings?: ReactNode;
  approvalSlot?: Ref<HTMLDivElement>; commandBridge: boolean;
}) {
  const t = useT();
  return (
    <header className="difm-page-bar">
      <PageHistoryButtons commandBridge={commandBridge} />
      <div className="difm-page-bar-actions" role="group" aria-label={t('App controls')}>
        {assistant}
        {keys}
        {settings}
        {notifications && <NotificationBell bridge={notifications} />}
      </div>
      {approvalSlot && <div id={chatApprovalNoticeId} ref={approvalSlot} />}
    </header>
  );
}
