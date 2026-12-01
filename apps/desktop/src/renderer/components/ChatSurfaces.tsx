import React, { useState, type ReactNode } from 'react';
import type { ChatTransport } from '@jini-ai/chat';
import { A2uiSurfaceCard, ChatSurfacesProvider, createExtEventRendererRegistry, JiniChatProvider, type ChatSurfaces } from '@jini-ai/chat/react';
import { a2uiSurfaceIdOf } from '@jini-ai/protocol/a2ui';
import { buildA2uiCatalogFromRegistry } from '@jini-ai/ui/a2ui';
import { Pie, PieChart, Sector } from 'recharts';
import type { z } from 'zod/v3';
import { ChatSecretCard, secretCardSlot } from './ChatSecretCard.tsx';
import { readBridge } from '../bridge.ts';
import { pieChartComponentId, pieChartProps } from '../../contracts/chat-chart.ts';

const colors = ['#3865ce', '#d36c31', '#168573', '#9652b6', '#b8900b', '#c64e6a'];

export function PieChartFigure({ title, data }: z.infer<typeof pieChartProps>) {
  return <figure className="difm-chat-pie" aria-label={title ?? 'Pie chart'}>
    {title && <figcaption>{title}</figcaption>}
    <PieChart width={200} height={200} style={{ maxWidth: '100%' }}>
      <Pie data={data} nameKey="name" dataKey="value" outerRadius="90%" isAnimationActive={false}
        shape={(slice) => <Sector {...slice} aria-label={`${slice.name} ${slice.value}`}
          fill={colors[slice.index % colors.length]} />} />
    </PieChart>
    <ul className="difm-chat-pie-legend">
      {data.map(({ name, value }, index) => <li key={index}>
        <span aria-hidden="true" style={{ backgroundColor: colors[index % colors.length] }} />{name} {value}
      </li>)}
    </ul>
  </figure>;
}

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

const surfaces: ChatSurfaces = {
  mcpUi: { Host: () => null },
  interactiveUi: { defaultRegistry: {
    list: () => [pieChartEntry],
    resolveById: ({ id }) => id === pieChartComponentId ? pieChartEntry : null,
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
  return <ChatSurfacesProvider surfaces={surfaces}>
    <JiniChatProvider transport={transport} extEventRendererRegistry={extensions}>{children}</JiniChatProvider>
  </ChatSurfacesProvider>;
}
