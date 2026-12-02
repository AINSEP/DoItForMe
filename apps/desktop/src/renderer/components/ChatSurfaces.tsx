import React, { useState, type ReactNode } from 'react';
import { useI18n } from '@jini-ai/ui';
import type { ChatTransport } from '@jini-ai/chat';
import { A2uiSurfaceCard, ChatSurfacesProvider, createExtEventRendererRegistry, JiniChatProvider, type ChatSurfaces } from '@jini-ai/chat/react';
import { a2uiSurfaceIdOf } from '@jini-ai/protocol/a2ui';
import { buildA2uiCatalogFromRegistry } from '@jini-ai/ui/a2ui';
import { chatDeckEntry } from '../pages/slides/DeckEmbed.tsx';
import { chatViewEntry } from '../views/ChatView.tsx';
import { dataViewEntry } from './ChatDataView.tsx';
import { PieChartFigure } from './ChatPieChart.tsx';
export { PieChartFigure } from './ChatPieChart.tsx';
import type { z } from 'zod/v3';
import { ChatSecretCard, secretCardSlot } from './ChatSecretCard.tsx';
import { readBridge } from '../bridge.ts';
import { pieChartComponentId, pieChartProps } from '../../contracts/chat-chart.ts';

function ChatPieChart(props: z.infer<typeof pieChartProps>) {
  const bridge = readBridge({ win: window })?.appData;
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const openChart = () => {
    if (!bridge || busy) return;
    setBusy(true);
    setError('');
    void bridge.saveChart({ components: [{ id: 'root', component: pieChartComponentId, ...props }] })
      .then(({ id }) => { window.location.hash = `/playground?chart=${id}`; })
      .catch(() => setError('Could not save this chart.'))
      .finally(() => setBusy(false));
  };
  return <div>
    <PieChartFigure {...props} />
    {bridge && <button className="difm-button" type="button" disabled={busy} onClick={openChart}>Open in Playground</button>}
    {error && <p role="alert">{error}</p>}
  </div>;
}

const pieChartEntry = {
  id: pieChartComponentId, provider: 'recharts', capabilities: ['pie chart'], propsSchema: pieChartProps,
  Component: ({ title, data }: Record<string, unknown>) => <ChatPieChart {...pieChartProps.parse({ title, data })} />,
};

const entries = [pieChartEntry, dataViewEntry, chatViewEntry, chatDeckEntry];
const surfaces: ChatSurfaces = {
  mcpUi: { Host: () => null },
  interactiveUi: { defaultRegistry: {
    list: () => entries,
    resolveById: ({ id }) => entries.find((entry) => entry.id === id) ?? null,
  } },
  a2ui: { catalogFromRegistry: buildA2uiCatalogFromRegistry },
  page: { getModelContext: () => undefined },
};

const clock = { nowMs: Date.now };
const extensions = createExtEventRendererRegistry({});
extensions.register({ name: 'a2ui', renderer: (props) => <A2uiSurfaceCard {...props} clock={clock} /> }, {
  slotKey: ({ data }) => a2uiSurfaceIdOf({ message: data }),
});

extensions.register({ name: 'mcp-ui', renderer: (props) => <ChatSecretCard {...props} /> }, { slotKey: secretCardSlot });

export function DesktopChatSurfaces({ transport, children }: { transport: ChatTransport; children: ReactNode }) {
  const { locale, t } = useI18n();
  return <ChatSurfacesProvider surfaces={surfaces}>
    <JiniChatProvider transport={transport} i18n={{ locale, t }} extEventRendererRegistry={extensions}>{children}</JiniChatProvider>
  </ChatSurfacesProvider>;
}
