import { assetHref } from '@difm/contracts/route-location';
import { useCallback, useEffect, useSyncExternalStore, type ReactNode, type Ref } from 'react';
import { useT } from '@jini-ai/ui';
import { reportRendererFailure } from '@difm/chat/react';
import type { PageHistoryDirection } from '../../contracts/commands.ts';
import { invoke } from '../bridge.ts';
import { readPageHistory, stepPageHistory, subscribePageHistory } from '../page-history.ts';
import { readPageReload, reloadPage, subscribePageReload } from '../page-reload.ts';
import { hasWorkspaceModal } from '../components/workspace-overlay-focus.ts';
import { Glyph } from './IconButton.tsx';

export const assistantId = 'difm-assistant';
export const chatApprovalNoticeId = 'difm-chat-approval-slot';

export function SidebarBrand({ version, useTranslate = useT }: { version: string | null; useTranslate?: typeof useT }) {
  const t = useTranslate();
  return <div className="difm-sidebar-brand" title={[t('Do It For Me'), version].filter(Boolean).join(' ')}>
    <img src={assetHref('logo-mark.svg')} alt="" width="28" height="28" />
    <span><strong>{t('Do It For Me')}</strong>{version && <small>{version}</small>}</span>
  </div>;
}

export const isMac = /Mac|iPhone|iPad/u.test(navigator.platform);
const getCanGoBack = () => readPageHistory().canGoBack;
const getCanGoForward = () => readPageHistory().canGoForward;

function historyShortcut(event: KeyboardEvent): PageHistoryDirection | undefined {
  if (event.defaultPrevented || event.shiftKey || event.altKey || !(isMac ? event.metaKey : event.ctrlKey)) return;
  if (event.key === '[') return 'back';
  if (event.key === ']') return 'forward';
}

/** One step for the arrow buttons and the command palette, through the command the AI uses. */
export function runPageStep(direction: PageHistoryDirection, commandBridge: boolean) {
  if (!commandBridge) {
    stepPageHistory(direction);
    return;
  }
  void invoke(direction === 'back' ? 'navigation.back' : 'navigation.forward', {})
    .catch((error: unknown) => reportRendererFailure(error, 'Step through page history'));
}

/** The click goes through navigation.reload, the same command the AI uses; without the bridge it reloads directly. */
export function runPageReload(commandBridge: boolean) {
  if (commandBridge) void invoke('navigation.reload', {}).catch(reloadPage);
  else reloadPage();
}

function PageHistoryButtons({ commandBridge, useTranslate = useT }: { commandBridge: boolean; useTranslate?: typeof useT }) {
  const t = useTranslate();
  const canGoBack = useSyncExternalStore(subscribePageHistory, getCanGoBack);
  const canGoForward = useSyncExternalStore(subscribePageHistory, getCanGoForward);
  const step = useCallback((direction: PageHistoryDirection) => runPageStep(direction, commandBridge), [commandBridge]);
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
      ['back', 'Go back', '[', 'arrow-left-line', canGoBack],
      ['forward', 'Go forward', ']', 'arrow-right-line', canGoForward],
    ] as const).map(([direction, label, key, icon, available]) => <button key={direction} type="button" className="difm-icon-button"
      aria-label={t(label)} title={`${t(label)} (${isMac ? '⌘' : 'Ctrl+'}${key})`} aria-keyshortcuts={`${isMac ? 'Meta' : 'Control'}+${key}`}
      disabled={!available} onClick={() => step(direction)}><Glyph name={icon} size={16} /></button>)}
    <ReloadButton commandBridge={commandBridge} />
  </div>;
}

function ReloadButton({ commandBridge, useTranslate = useT }: { commandBridge: boolean; useTranslate?: typeof useT }) {
  const t = useTranslate();
  const reload = useCallback(() => runPageReload(commandBridge), [commandBridge]);
  // The generation doubles as a key so the icon replays its turn on every reload, from a click or from the AI.
  const generation = useSyncExternalStore(subscribePageReload, readPageReload);
  return <button type="button" className="difm-icon-button difm-page-reload" aria-label={t('Reload this page')} title={t('Reload this page')}
    onClick={reload}><Glyph key={generation} name="refresh-line" size={16} className={generation ? 'is-turning' : undefined} /></button>;
}

export function PageBar({ notifications, keys, assistant, settings, end, approvalSlot, commandBridge, useTranslate = useT }: {
  notifications?: ReactNode; keys?: ReactNode; assistant?: ReactNode; settings?: ReactNode; end?: ReactNode;
  approvalSlot?: Ref<HTMLDivElement>; commandBridge: boolean; useTranslate?: typeof useT;
}) {
  const t = useTranslate();
  return (
    <header className="difm-page-bar">
      <PageHistoryButtons commandBridge={commandBridge} />
      <div className="difm-page-bar-actions" role="group" aria-label={t('App controls')}>
        {assistant}
        {keys}
        {settings}
        {notifications}
        {end}
      </div>
      {approvalSlot && <div id={chatApprovalNoticeId} ref={approvalSlot} />}
    </header>
  );
}
