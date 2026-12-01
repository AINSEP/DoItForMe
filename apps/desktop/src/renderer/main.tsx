import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App.tsx';
import { readBridge } from './bridge.ts';
import { createNavModel } from './nav/nav-model.ts';
import { DIFM_PANELS, HOME_PANEL_ID } from './nav/panels.ts';
import '@fontsource-variable/dm-sans';
import '@fontsource-variable/space-grotesk';
import '@jini-ai/ui/remixicon.css';
import './styles.css';

const root = document.getElementById('root');
if (!root) throw new Error('Missing #root element.');

// Built-in panels today; later this list is read from app.db and merged with plugin pages.
const model = createNavModel({ panels: DIFM_PANELS, defaultPanelId: HOME_PANEL_ID });

createRoot(root).render(
  <StrictMode>
    <App model={model} bridge={readBridge({ win: window })} />
  </StrictMode>,
);
