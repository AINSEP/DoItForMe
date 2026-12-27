import { operationError } from '@difm/contracts';
import type { useT } from '@jini-ai/ui';
import { useCallback, useMemo, useRef, useState, type ComponentType } from 'react';
import type { ChatMessage } from '@jini-ai/chat';
import type { SkillLearningStatus } from '@difm/contracts';
import type { HistoryUi } from './PastChats.js';

const statusText: Record<SkillLearningStatus, string> = {
  reviewing: 'Marked successful. Looking for a reusable skill…',
  proposal: 'Marked successful. A skill proposal is ready.',
  'no-proposal': 'Marked successful. The assistant found no skill to propose.',
  failed: 'Marked successful. The skill review could not finish.',
  accepted: 'Marked successful. The proposed skill was accepted.',
  rejected: 'Marked successful. The proposed skill was rejected.',
};

const statusIcon: Record<SkillLearningStatus, string> = {
  reviewing: 'loader-4-line',
  proposal: 'lightbulb-line',
  'no-proposal': 'thumb-up-fill',
  failed: 'refresh-line',
  accepted: 'thumb-up-fill',
  rejected: 'thumb-up-fill',
};

type Run = { runId: string; replyId?: string };
type LatestRun = Run & { messageId: string };
type MarkInput = Run & { conversationId: string };
export type SkillMarkUi = Pick<HistoryUi, 'useT' | 'IconButton'> & {
  openSkills: () => void;
  useStatus: (input: MarkInput) => { value?: SkillLearningStatus | null; error?: string } | undefined;
  mark: (input: MarkInput) => Promise<unknown>;
};

/** The latest finished reply in the transcript, if the last turn succeeded. */
function latestRun(messages: readonly ChatMessage[]): LatestRun | undefined {
  const last = messages.at(-1);
  if (last?.role !== 'assistant' || !last.runId || last.runStatus !== 'succeeded') return undefined;
  const user = messages.findLast((message) => message.role === 'user');
  return { runId: last.runId, messageId: last.id, replyId: user ? 'reply-' + user.id : undefined };
}

function useMark({ ui, run, conversationId }: { ui: SkillMarkUi; run: Run; conversationId: string }) {
  const { runId, replyId } = run;
  const request = useMemo(() => ({ runId, replyId, conversationId }), [runId, replyId, conversationId]);
  const state = ui.useStatus(request);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const mark = () => {
    setSubmitting(true);
    setError('');
    void ui.mark(request)
      .catch((cause: unknown) => setError(operationError({ error: cause, fallback: 'Could not mark this run successful.' })))
      .finally(() => setSubmitting(false));
  };
  return { status: state?.value ?? null, ready: Boolean(state), failure: error || state?.error, submitting, mark };
}

function markLabel(status: SkillLearningStatus | null) {
  if (!status) return 'Mark the last reply successful';
  if (status === 'failed') return 'Retry skill review';
  if (status === 'proposal') return 'A skill proposal is ready. Open Skills';
  return statusText[status];
}

function MarkButton({ ui, run, conversationId, useMarkState }: { ui: SkillMarkUi; useMarkState: typeof useMark; run: Run; conversationId: string }) {
  const t = ui.useT();
  const { status, ready, failure, submitting, mark } = useMarkState({ ui, run, conversationId });
  if (!ready) return null;
  const actionable = !status || status === 'failed' || status === 'proposal';
  const click = () => {
    if (status === 'proposal') ui.openSkills();
    else mark();
  };
  return <>
    <ui.IconButton className="jini-message-action-btn difm-skill-mark" label={failure ? t(failure) : t(markLabel(status))}
      icon={status ? statusIcon[status] : 'thumb-up-line'} data-status={failure ? 'error' : status ?? 'none'}
      disabled={submitting || !actionable} onClick={click} />
    <span className="difm-visually-hidden" role="status">{status ? t(statusText[status]) : ''}</span>
  </>;
}

/**
 * A compact “this reply worked” control beside that reply's Copy button. Marking a run successful asks the
 * assistant to look for a reusable skill; the result shows in the icon and its tooltip.
 */
export function ChatSkillMark({ ui, messages, conversationId, busy }: {
  ui?: SkillMarkUi; messages: readonly ChatMessage[]; conversationId?: string; busy: boolean;
}) {
  const run = useMemo(() => latestRun(messages), [messages]);
  if (busy || !ui || !conversationId || !run) return null;
  return <MarkButton useMarkState={useMark} key={run.runId} ui={ui} run={run} conversationId={conversationId} />;
}

type MarkProps = { messages: readonly ChatMessage[]; conversationId?: string; busy: boolean };

/**
 * The chat pane's per-message actions: only the reply that can be marked gets the control. The callback
 * changes only when that reply does, so streaming and typing do not re-render every transcript row.
 */
export function useReplyMark({ Mark, messages, conversationId, busy }: MarkProps & { Mark: ComponentType<MarkProps> }) {
  const shown = useRef(messages);
  shown.current = messages;
  const run = busy ? undefined : latestRun(messages);
  const replyId = run?.messageId;
  const runId = run?.runId;
  return useCallback((message: ChatMessage) => message.id === replyId
    ? <Mark key={runId} messages={shown.current} conversationId={conversationId} busy={false} />
    : null, [Mark, replyId, runId, conversationId]);
}
