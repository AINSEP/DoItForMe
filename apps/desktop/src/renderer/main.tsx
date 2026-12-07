import './pages/design/excalidraw-assets.ts';
import { useT } from '@jini-ai/ui';
import { StrictMode, useSyncExternalStore } from 'react';
import { I18nProvider } from '@jini-ai/ui';
import { dictionaries } from './i18n/dictionaries.ts';
import { fallbackLocale } from './i18n/locales.ts';
import { createRoot } from 'react-dom/client';
import { createKit, KitProvider, SecretInput, useOverlayContainer, useSecretReveal } from '@jini-ai/ui-kit/react';
import { UiKitProvider, type UiKit } from '@jini-ai/ui/react-kit';
import { StickyWindow } from './pages/stickies/StickyWindow.tsx';
import { App } from './App.tsx';
import { readBridge, readStickyWindow } from './bridge.ts';
import { installBrowserBridge } from './web/browser-bridge.ts';
import { installTooltips } from './components/tooltips.ts';
import { applyFirstPaintAppearance } from './appearance.ts';
import { BrowserConfirmations } from './web/BrowserConfirmations.tsx';
import { createNavModel } from './nav/nav-model.ts';
import { DIFM_PANELS, HOME_PANEL_ID } from './nav/panels.ts';
import remixIcons from '@jini-ai/ui/remixicon.css?inline';
import './pages/secrets.css';
import './styles.css';

const sticky = readStickyWindow();
const browserReload = sticky ? undefined : installBrowserBridge({ win: window });
const stickyLocale = new URLSearchParams(window.location.search).get('locale') === 'es' ? 'es' : 'en';
if (sticky) document.documentElement.lang = stickyLocale;

function BrowserReconnect({ status }: { status: NonNullable<typeof browserReload> }) {
  const t = useT();
  const reloadRequired = useSyncExternalStore(status.subscribe, status.getSnapshot);
  if (!reloadRequired) return null;
  return <aside role="alert" className="difm-preference-status difm-browser-reconnect">
    {t('The local DIFM host restarted. Reload to reconnect.')}
    <button className="difm-button" type="button" onClick={() => window.location.reload()}>{t('Reload DIFM')}</button>
  </aside>;
}

applyFirstPaintAppearance();
installTooltips();

const iconStyle = document.createElement('style');
iconStyle.dataset['jiniRemixicon'] = '';
iconStyle.textContent = remixIcons;
document.head.append(iconStyle);

const componentKit = createKit({}, { id: 'difm' });
const uiKit = { components: { SecretInput }, hooks: { useOverlayContainer, useSecretReveal } } satisfies UiKit;
const root = document.getElementById('root');
if (!root) throw new Error('Missing #root element.');

// App extends the built-in panels with task types from the local database.
const model = createNavModel({ panels: DIFM_PANELS, defaultPanelId: HOME_PANEL_ID });

createRoot(root).render(
  <StrictMode>
    <KitProvider kit={componentKit}>
      <UiKitProvider kit={uiKit}>
        <I18nProvider dictionaries={dictionaries} fallbackLocale={fallbackLocale} initialLocale={sticky ? stickyLocale : undefined}>
          {sticky ? <StickyWindow bridge={sticky} /> : <App model={model} bridge={readBridge({ win: window })} />}
          <BrowserConfirmations />
          {browserReload && <BrowserReconnect status={browserReload} />}
        </I18nProvider>
      </UiKitProvider>
    </KitProvider>
  </StrictMode>,
);
