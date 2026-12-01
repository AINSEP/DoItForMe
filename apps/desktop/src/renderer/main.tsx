import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { createKit, KitProvider, SecretInput, useOverlayContainer, useSecretReveal } from '@jini-ai/ui-kit/react';
import { UiKitProvider, type UiKit } from '@jini-ai/ui/react-kit';
import { App } from './App.tsx';
import { readBridge } from './bridge.ts';
import { installBrowserBridge } from './web/browser-bridge.ts';
import { createNavModel } from './nav/nav-model.ts';
import { DIFM_PANELS, HOME_PANEL_ID } from './nav/panels.ts';
import '@fontsource-variable/dm-sans';
import '@fontsource-variable/space-grotesk';
import remixIcons from '@jini-ai/ui/remixicon.css?inline';
import './pages/secrets.css';
import './styles.css';

installBrowserBridge({ win: window });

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
        <App model={model} bridge={readBridge({ win: window })} />
      </UiKitProvider>
    </KitProvider>
  </StrictMode>,
);
