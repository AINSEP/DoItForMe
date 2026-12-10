import { Fragment, useSyncExternalStore, type ReactNode, type Ref } from 'react';
import { useT } from '@jini-ai/ui';
import { NotificationBell } from '../composition/messaging-notify.tsx';
import { ActionModeBanners } from '../composition/extensions.tsx';
import type { RendererSlots } from '../composition/slots.ts';
import { SettingsMenu } from '../components/SettingsMenu.tsx';
import type { useInterfacePreferences } from '../hooks/use-interface-preferences.ts';
import { AssistantLauncher, type useAssistantCorner } from '../components/AssistantLauncher.tsx';
import { PageBar } from '../shared/ShellChrome.tsx';
import { readPageReload, subscribePageReload } from '../page-reload.ts';
import type { DifmBridge } from '../../contracts/bridge.ts';
import type { ChatDockControls } from './WorkspaceChat.tsx';

function PageNotifications({ bridge }: { bridge: NonNullable<DifmBridge['notifications']> | undefined }) {
  return bridge ? <NotificationBell bridge={bridge} /> : null;
}

export function WorkspacePageColumn({ bridge, presentation, chatPage, drawerOpen, dock, placement, approvalSlot, keys, slots, children }: {
  bridge?: DifmBridge; presentation: ReturnType<typeof useInterfacePreferences>; chatPage: boolean; drawerOpen: boolean;
  dock: Pick<ChatDockControls, 'assistantButton' | 'fabButton' | 'dockOpen' | 'toggle'>; placement: ReturnType<typeof useAssistantCorner>;
  approvalSlot: Ref<HTMLDivElement>; keys: ReactNode; slots?: RendererSlots; children: ReactNode;
}) {
  const { theme, font, locale } = presentation.preferences;
  const reloadGeneration = useSyncExternalStore(subscribePageReload, readPageReload);
  return <div className="difm-page-frame" inert={drawerOpen}>
    <PageBar end={slots?.pageBarEnd} commandBridge={Boolean(bridge?.commands)} approvalSlot={drawerOpen ? undefined : approvalSlot} notifications={<PageNotifications bridge={bridge?.notifications} />}
      keys={keys}
      settings={<SettingsMenu theme={theme} font={font} locale={locale} onLocaleChange={presentation.onLocaleChange}
        onThemeChange={presentation.onThemeChange} onFontChange={presentation.onFontChange} />}
      assistant={!chatPage && <AssistantLauncher button={dock.assistantButton} open={dock.dockOpen} toggle={dock.toggle} placement={placement} />} />
    {!drawerOpen && <ActionModeBanners bridge={bridge} />}
    {!chatPage && <div className="difm-page-body">
      <Fragment key={reloadGeneration}>{children}</Fragment>
      {!dock.dockOpen && <AssistantLauncher floating button={dock.fabButton} open={false} toggle={dock.toggle} placement={placement} />}
    </div>}
  </div>;
}

export function SkipLink({ useTranslate = useT }: { useTranslate?: typeof useT }) {
  const t = useTranslate();
  return (
    <a href="#main-content" className="difm-skip" onClick={(event) => {
      event.preventDefault(); document.getElementById('main-content')?.focus();
    }}>{t('Skip to content')}</a>
  );
}
