import { createContext, useContext, useEffect, useMemo, useRef, type ReactNode } from 'react';
import { McpUiHost } from '@jini-ai/ui/mcp-ui';
import { mcpUiSandboxPath, mcpUiSandboxUrl } from '../../contracts/mcp-ui-sandbox.ts';
import { hasBrowserBridge } from '../web/browser-bridge.ts';
import { parseUIResource, readActionPlan, type McpUiToolCallHandler } from '@jini-ai/protocol/mcp-ui';
import { approvalDecision, approvalTool, approvalUriPrefix } from '../../contracts/chat-approval.ts';
import type { ChatBridge } from '../../contracts/bridge.ts';
import { openCardLink } from '../external-link.ts';
import { usePageHash } from '../pages/notes/shared.ts';
import { useI18n, useT } from '@jini-ai/ui';
import type { ChatTransport } from '@jini-ai/chat';
import { A2uiSurfaceCard, ChatSurfacesProvider, createExtEventRendererRegistry, JiniChatProvider, McpUiSurfaceCard, mcpUiSurfaceSlotKey, type ExtEventRenderProps, type ChatSurfaces } from '@jini-ai/chat/react';
import { a2uiSurfaceIdOf } from '@jini-ai/protocol/a2ui';
import { buildA2uiCatalogFromRegistry } from '@jini-ai/ui/a2ui';
import { chatDeckEntry } from '../pages/slides/DeckEmbed.tsx';
import { chatViewEntry } from '../views/ChatView.tsx';
import { dataViewEntry } from './ChatDataView.tsx';
import { PieChartFigure } from './ChatPieChart.tsx';
import { OpenChartButton } from './OpenChartButton.tsx';
import type { z } from 'zod/v3';
import { ChatSecretCard, secretCardSlot } from './ChatSecretCard.tsx';
import { pieChartComponentId, pieChartProps } from '../../contracts/chat-chart.ts';

function ChatPieChart(props: z.infer<typeof pieChartProps>) {
  return <div>
    <PieChartFigure {...props} />
    <OpenChartButton spec={{ components: [{ id: 'root', component: pieChartComponentId, ...props }] }} />
  </div>;
}

const pieChartEntry = {
  id: pieChartComponentId, provider: 'recharts', capabilities: ['pie chart'], propsSchema: pieChartProps,
  Component: ({ title, data }: Record<string, unknown>) => <ChatPieChart {...pieChartProps.parse({ title, data })} />,
};

const entries = [pieChartEntry, dataViewEntry, chatViewEntry, chatDeckEntry];
const surfaces: ChatSurfaces = {
  mcpUi: { Host: McpUiHost },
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

const CardReply = createContext<McpUiToolCallHandler | undefined>(undefined);
function useSandboxProxyUrl() {
  return useMemo(() => new URL(hasBrowserBridge(window) ? `http://127.0.0.1:${location.port}${mcpUiSandboxPath}` : mcpUiSandboxUrl), []);
}

function useApprovalCardFocus(cardId: string | undefined) {
  const hash = usePageHash();
  const card = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!cardId || new URLSearchParams(hash.split('?')[1]).get('approval') !== cardId) return;
    const frame = requestAnimationFrame(() => {
      card.current?.scrollIntoView({ block: 'center' });
      card.current?.focus({ preventScroll: true });
    });
    return () => cancelAnimationFrame(frame);
  }, [cardId, hash]);
  return card;
}

function McpCard(props: ExtEventRenderProps) {
  const t = useT();
  const redeem = useContext(CardReply);
  const sandboxProxyUrl = useSandboxProxyUrl();
  const resource = parseUIResource({ value: props.events.at(-1) });
  const uri = resource?.resource.uri;
  const cardId = uri?.startsWith(approvalUriPrefix) ? uri.slice(approvalUriPrefix.length) : undefined;
  const card = useApprovalCardFocus(cardId);
  if (!resource) return <ChatSecretCard {...props} />;
  // Stopping detaches the live stream before the saved outcome can reach this transcript.
  const pending = cardId && !props.runStreaming && readActionPlan({ resource });
  const approvalProps = cardId ? { onToolCall: redeem, maxHeight: Number.POSITIVE_INFINITY } : undefined;
  return <div ref={card} tabIndex={cardId ? -1 : undefined} data-approval-card={cardId}>
    {pending ? <div className="mcpui-surface-card mcpui-surface-card-closed" role="status">
      {pending.title} {' '}{t('This approval is no longer available.')}
    </div> : <McpUiSurfaceCard {...props} {...approvalProps} sandboxProxyUrl={sandboxProxyUrl} onOpenLink={openCardLink} />}
  </div>;
}

extensions.register({ name: 'mcp-ui', renderer: (props) => <McpCard {...props} /> }, {
  slotKey: (input) => secretCardSlot(input) ?? mcpUiSurfaceSlotKey(input),
});

export function DesktopChatSurfaces({ transport, children, approvals, conversationId }: {
  transport: ChatTransport; children: ReactNode; approvals?: ChatBridge['approvals']; conversationId?: string;
}) {
  const { locale, t } = useI18n();
  const redeem: McpUiToolCallHandler = ({ name, arguments: args }) => {
    const answer = approvalDecision.safeParse(args);
    if (name !== approvalTool || !answer.success || !conversationId || !approvals) throw new Error(t('This approval is no longer available.'));
    return approvals.recordDecision({ conversationId, answer: answer.data });
  };
  return <ChatSurfacesProvider surfaces={surfaces}>
    <JiniChatProvider transport={transport} i18n={{ locale, t }} extEventRendererRegistry={extensions}><CardReply.Provider value={redeem}>{children}</CardReply.Provider></JiniChatProvider>
  </ChatSurfacesProvider>;
}
