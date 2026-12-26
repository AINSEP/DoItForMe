import { createContext, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { McpUiHost } from '@jini-ai/ui/mcp-ui';
import { parseUIResource, readActionPlan, type McpUiToolCallHandler } from '@jini-ai/protocol/mcp-ui';
import { SURFACE_EXCHANGE_ID_PARAM } from '@jini-ai/core';
import type { QuestionForm as Form } from '@jini-ai/chat/core';
import { approvalFormMeta, approvalDecision, approvalTool, approvalUriPrefix, askChoiceToolId, choiceAnswer, choiceUriPrefix } from '@difm/contracts';
import type { ApprovalAnswer, ChoiceAnswer } from '@difm/contracts';
import type { ComponentType } from 'react';
import { useI18n, useT } from '@jini-ai/ui';
import type { ChatTransport } from '@jini-ai/chat';
import { A2uiSurfaceCard, ChatSurfacesProvider, createExtEventRendererRegistry, JiniChatProvider, McpUiSurfaceCard, QuestionForm, mcpUiSurfaceSlotKey, type ExtEventRenderProps, type ChatSurfaces } from '@jini-ai/chat/react';
import { a2uiSurfaceIdOf } from '@jini-ai/protocol/a2ui';
import { buildA2uiCatalogFromRegistry } from '@jini-ai/ui/a2ui';
import { ChartDrawReportContext } from '@jini-ai/ui/charts/react';
import type { z } from 'zod/v3';
import { secretCardSlot } from './ChatSecretCard.js';
import type { DeliverTypedAnswer, TypedAnswerDelivery } from '@jini-ai/chat/react/chat-pane';
import { recordFailureCopy } from './failures.js';
import { pieChartComponentId, pieChartProps } from '@difm/contracts';

type SurfaceEntry = ReturnType<NonNullable<ChatSurfaces['interactiveUi']>['defaultRegistry']['list']>[number];
type Pie = z.infer<typeof pieChartProps>;
export type ChatSurfaceUi = {
  useT: typeof useT; useI18n: typeof useI18n; usePageHash: () => string;
  sandboxUrl: () => URL;
  openCardLink: (url: string) => void;
  renderPie: (props: Pie) => ReactNode;
  entries: SurfaceEntry[];
  ChatSecretCard: ComponentType<ExtEventRenderProps>;
};

function makePieEntry(ui: ChatSurfaceUi) {
  return {
    id: pieChartComponentId, provider: 'recharts', capabilities: ['pie chart'], propsSchema: pieChartProps,
    Component: ({ title, data }: Record<string, unknown>) => ui.renderPie(pieChartProps.parse({ title, data })),
  };
}

function bindSurfaceCatalog(entries: SurfaceEntry[]): ChatSurfaces {
  return {
    mcpUi: { Host: McpUiHost },
    interactiveUi: {
      // Without it a drawn chart and its data table look the same to the card, and stay unconfirmed.
      DrawReportProvider: ChartDrawReportContext.Provider,
      defaultRegistry: {
        list: () => entries,
        resolveById: ({ id }) => entries.find((entry) => entry.id === id) ?? null,
      },
    },
    a2ui: { catalogFromRegistry: buildA2uiCatalogFromRegistry },
    page: { getModelContext: () => undefined },
  };
}

const clock = { nowMs: Date.now };
const CardReply = createContext<{ approval: McpUiToolCallHandler; choice: McpUiToolCallHandler } | undefined>(undefined);
function useApprovalCardFocus(cardId: string | undefined, hash: string) {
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

type ApprovalForm = { form: Form; mode: 'batch' | 'browser'; raw?: string };

function ApprovalQuestion({ form, mode, raw, active, redeem, t }: ApprovalForm & {
  active: boolean; redeem?: McpUiToolCallHandler; t: ReturnType<typeof useT>;
}) {
  const [error, setError] = useState('');
  const [sending, setSending] = useState(false);
  const busy = useRef(false);
  const submit = async (answer: Record<string, unknown>) => {
    if (!active || !redeem || busy.current) return;
    busy.current = true;
    setSending(true);
    setError('');
    try {
      await redeem({ name: approvalTool, arguments: { [SURFACE_EXCHANGE_ID_PARAM]: form.id, ...answer } });
    } catch (error) {
      busy.current = false;
      setSending(false);
      setError(t(recordFailureCopy(error, 'This approval is no longer available.')));
    }
  };
  if (!active) return <div role="status">{form.title} {t('This approval is no longer available.')}</div>;
  return <div data-approval-inline={form.title}>
    <QuestionForm form={form} interactive={!sending} onSubmit={(_, answers) => {
      void submit(mode === 'batch' ? { selected: answers.selected ?? [] } : { browserAccess: answers.browserAccess });
    }} />
    <button type="button" className="difm-button" data-approval-decision="cancel" disabled={sending} onClick={() => { void submit({ decision: 'cancel' }); }}>
      {t(mode === 'batch' ? 'Deny all' : 'Decline')}
    </button>
    {error && <div role="alert">{error}</div>}
    {raw && <details><summary>{t('View raw')}</summary><pre>{raw}</pre></details>}
  </div>;
}

function renderApprovalCard({ resource, active, redeem, t }: {
  resource: NonNullable<ReturnType<typeof parseUIResource>>;
  active: boolean; redeem?: McpUiToolCallHandler; t: ReturnType<typeof useT>;
}) {
  // Stopping detaches the live stream before the saved outcome can reach this transcript.
  const pending = !active && readActionPlan({ resource });
  const form = resource.resource._meta?.[approvalFormMeta] as ApprovalForm | undefined;
  if (form) return <ApprovalQuestion key={form.form.id} {...form} active={active} redeem={redeem} t={t} />;
  if (pending) return <div className="mcpui-surface-card mcpui-surface-card-closed" role="status">
    {pending.title} {' '}{t('This approval is no longer available.')}
  </div>;
}

function ChoiceCard({ id, redeem, ui, ...props }: ExtEventRenderProps & { id: string; redeem?: McpUiToolCallHandler; ui: ChatSurfaceUi }) {
  const t = ui.useT();
  const sandboxProxyUrl = useMemo(ui.sandboxUrl, [ui]);
  const respond: McpUiToolCallHandler = (call) => {
    const answer = choiceAnswer.shape.answer.safeParse(call.arguments);
    if (!props.runStreaming || !redeem || !answer.success || !('__exchangeId' in answer.data) || answer.data.__exchangeId !== id) {
      throw new Error(t('This choice is no longer available.'));
    }
    return redeem(call);
  };
  return <div data-choice-card={props.runStreaming ? 'live' : 'closed'}>
    <McpUiSurfaceCard {...props} onToolCall={respond} maxHeight={Number.POSITIVE_INFINITY}
      sandboxProxyUrl={sandboxProxyUrl} onOpenLink={ui.openCardLink} />
  </div>;
}

function McpCard({ ui, useFocus, ...props }: ExtEventRenderProps & { ui: ChatSurfaceUi; useFocus: typeof useApprovalCardFocus }) {
  const t = ui.useT();
  const { approval: redeemApproval, choice: redeemChoice } = useContext(CardReply) ?? {};
  const sandboxProxyUrl = useMemo(ui.sandboxUrl, [ui]);
  const hash = ui.usePageHash();
  const resource = parseUIResource({ value: props.events.at(-1) });
  const uri = resource ? resource.resource.uri : '';
  const cardId = uri.startsWith(approvalUriPrefix) ? uri.slice(approvalUriPrefix.length) : undefined;
  const card = useFocus(cardId, hash);
  if (!resource) return <ui.ChatSecretCard {...props} />;
  if (uri.startsWith(choiceUriPrefix)) {
    return <ChoiceCard {...props} id={uri.slice(choiceUriPrefix.length)} redeem={redeemChoice} ui={ui} />;
  }
  const approval = cardId ? renderApprovalCard({ resource, active: props.runStreaming === true, redeem: redeemApproval, t }) : undefined;
  const approvalProps = cardId ? { onToolCall: redeemApproval, maxHeight: Number.POSITIVE_INFINITY } : undefined;
  return <div ref={card} tabIndex={cardId ? -1 : undefined} data-approval-card={cardId}>
    {approval ?? <McpUiSurfaceCard {...props} {...approvalProps} sandboxProxyUrl={sandboxProxyUrl} onOpenLink={ui.openCardLink} />}
  </div>;
}

export function bindChatSurfaces(ui: ChatSurfaceUi) {
  const surfaces = bindSurfaceCatalog([makePieEntry(ui), ...ui.entries]);
  const extensions = createExtEventRendererRegistry({});
  extensions.register({ name: 'a2ui', renderer: (props) => <A2uiSurfaceCard {...props} clock={clock} /> }, {
    slotKey: ({ data }) => a2uiSurfaceIdOf({ message: data }),
  });

  extensions.register({ name: 'mcp-ui', renderer: (props) => <McpCard {...props} ui={ui} useFocus={useApprovalCardFocus} /> }, {
    slotKey: (input) => secretCardSlot(input) ?? mcpUiSurfaceSlotKey(input),
  });

  return { surfaces, extensions };
}
export type ChatSurfaceBindings = ReturnType<typeof bindChatSurfaces>;

/** While a question card waits, Jini's pane hands composer text here instead of queueing it behind the run. */
export function typedAnswerDelivery({ conversationId, record }: {
  conversationId?: string; record?: (input: ChoiceAnswer) => Promise<{ delivered: boolean }>;
}): DeliverTypedAnswer | undefined {
  if (!conversationId || !record) return undefined;
  const deliver = ({ text }: { text: string }) => record({ conversationId, answer: { __typedAnswer: text } }).then(
    ({ delivered }): TypedAnswerDelivery => delivered ? 'delivered' : 'not-pending', (): TypedAnswerDelivery => 'failed');
  return Object.assign(deliver, { toolName: askChoiceToolId });
}

export function DesktopChatSurfaces({ transport, children, recordDecision, recordChoice, conversationId, useI18n: useCopy, bindings }: {
  useI18n: typeof useI18n; bindings: ChatSurfaceBindings;
  transport: ChatTransport; children: ReactNode; recordDecision?: (input: ApprovalAnswer) => Promise<unknown>;
  recordChoice?: (input: ChoiceAnswer) => Promise<unknown>; conversationId?: string;
}) {
  const { locale, t } = useCopy();
  const { surfaces, extensions } = bindings;
  const choice: McpUiToolCallHandler = ({ name, arguments: args }) => {
    const answer = choiceAnswer.safeParse({ conversationId, answer: args });
    if (name !== askChoiceToolId || !recordChoice || !answer.success) throw new Error(t('This choice is no longer available.'));
    return recordChoice(answer.data);
  };
  const approval: McpUiToolCallHandler = ({ name, arguments: args }) => {
    const answer = approvalDecision.safeParse(args);
    if (name !== approvalTool || !answer.success || !conversationId || !recordDecision) throw new Error(t('This approval is no longer available.'));
    return recordDecision({ conversationId, answer: answer.data });
  };
  return <ChatSurfacesProvider surfaces={surfaces}>
    <JiniChatProvider transport={transport} i18n={{ locale, t }} extEventRendererRegistry={extensions}><CardReply.Provider value={{ approval, choice }}>{children}</CardReply.Provider></JiniChatProvider>
  </ChatSurfacesProvider>;
}
