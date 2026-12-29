import { installRouteLinks } from '@difm/contracts/route-location';
import { useT } from '@jini-ai/ui';
import { StrictMode, useSyncExternalStore } from 'react';
import { I18nProvider } from '@jini-ai/ui';
import { dictionaries } from './i18n/dictionaries.ts';
import { fallbackLocale } from './i18n/locales.ts';
import { createRoot } from 'react-dom/client';
import { createKit, KitProvider, SecretInput, useOverlayContainer, useSecretReveal } from '@jini-ai/ui-kit/react';
import { UiKitProvider, type UiKit } from '@jini-ai/ui/react-kit';
import { App } from './App.tsx';
import { readBridge, readStickyWindow } from './bridge.ts';
import { StickyWindowRoute } from './composition/stickies.tsx';
import { installBrowserBridge } from './web/browser-bridge.ts';
import { installTooltips } from './components/tooltips.ts';
import { applyFirstPaintAppearance } from './appearance.ts';
import { startTheming } from './theme/theming.ts';
import { BrowserConfirmations } from './web/BrowserConfirmations.tsx';
import { createNavModel, DIFM_PANELS, HOME_PANEL_ID } from '@difm/contracts';
import { loadCalendarPage } from './composition/calendar-loader.ts';
import remixIcons from '@jini-ai/ui/remixicon.css?inline';
import '@jini-ai/theming/react.css';
import './styles.css';
import '@jini-ai/theming/shell.css';
import './diagnostics/recovery.css';
import { ShellErrorBoundary } from './diagnostics/boundaries.tsx';
import { rendererRecovery } from './diagnostics/port.ts';
import { recordWorkspacePage } from './composition/observability-transport.ts';
import { difmHarness } from './harness.ts';

const sticky = readStickyWindow();
const browserReload = sticky ? undefined : installBrowserBridge({ win: window });
const stickyLocale = new URLSearchParams(window.location.search).get('locale') === 'es' ? 'es' : 'en';
if (sticky) document.documentElement.lang = stickyLocale;

function BrowserReconnect({ status }: { status: NonNullable<typeof browserReload> }) {
  const t = useT();
  const reloadRequired = useSyncExternalStore(status.subscribe, status.getSnapshot);
  if (!reloadRequired) return null;
  return <aside role="alert" className="difm-preference-status difm-browser-reconnect">
    {t('The local Do It For Me host restarted. Reload to reconnect.')}
    <button className="difm-button" type="button" onClick={() => window.location.reload()}>{t('Reload Do It For Me')}</button>
  </aside>;
}

// Before React mounts, so the first render already reads the final address.
installRouteLinks();
Object.assign(window, { difmHarness });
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
const model = createNavModel({ panels: DIFM_PANELS.filter(({ id }) => id !== 'calendar' || loadCalendarPage), defaultPanelId: HOME_PANEL_ID });

const bridge = readBridge({ win: window });
// The theme sheets go after the app's own, so this runs once those are in the page.
const watchDisplay = bridge?.appData.onDisplayChanged;
startTheming({ live: !sticky, onChange: watchDisplay && ((listener) => watchDisplay({ listener })) });
if (!sticky && bridge) recordWorkspacePage();

// Caught render errors go to the app boundary as fixed metadata, not React's raw console dump.
createRoot(root, { onCaughtError: () => {} }).render(
  <StrictMode>
    <KitProvider kit={componentKit}>
      <UiKitProvider kit={uiKit}>
        <I18nProvider dictionaries={dictionaries} fallbackLocale={fallbackLocale} initialLocale={sticky ? stickyLocale : undefined}>
          <ShellErrorBoundary port={rendererRecovery}>
            {sticky ? <StickyWindowRoute bridge={sticky} /> : <App model={model} bridge={bridge} recovery={rendererRecovery} />}
            <BrowserConfirmations />
            {browserReload && <BrowserReconnect status={browserReload} />}
          </ShellErrorBoundary>
        </I18nProvider>
      </UiKitProvider>
    </KitProvider>
  </StrictMode>,
);
