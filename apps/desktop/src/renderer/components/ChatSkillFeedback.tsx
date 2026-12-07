import { useT } from '@jini-ai/ui';
import { useMemo, useState } from 'react';
import type { ChatMessage } from '@jini-ai/chat';
import type { SkillLearningStatus, SkillsBridge } from '../../contracts/skills.ts';
import { useSkillsQuery } from '../pages/skills/SkillDialogs.tsx';
import { IconButton } from '../shared/IconButton.tsx';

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

/** The latest finished reply in the transcript, if the last turn succeeded. */
function latestRun(messages: readonly ChatMessage[]): Run | undefined {
  const last = messages.at(-1);
  if (last?.role !== 'assistant' || !last.runId || last.runStatus !== 'succeeded') return undefined;
  const user = messages.findLast((message) => message.role === 'user');
  return { runId: last.runId, replyId: user ? 'reply-' + user.id : undefined };
}

function useMark({ bridge, run, conversationId }: { bridge: SkillsBridge; run: Run; conversationId: string }) {
  const { runId, replyId } = run;
  const request = useMemo(() => ({ action: 'status' as const, runId, replyId, conversationId }), [runId, replyId, conversationId]);
  const state = useSkillsQuery<SkillLearningStatus | null>({ bridge, request });
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const mark = () => {
    setSubmitting(true);
    setError('');
    void bridge.request({ action: 'mark', runId, replyId, conversationId })
      .catch((cause: unknown) => setError(cause instanceof Error ? cause.message : 'Could not mark this run successful.'))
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

function MarkButton({ bridge, run, conversationId }: { bridge: SkillsBridge; run: Run; conversationId: string }) {
  const t = useT();
  const { status, ready, failure, submitting, mark } = useMark({ bridge, run, conversationId });
  if (!ready) return null;
  const actionable = !status || status === 'failed' || status === 'proposal';
  const click = () => {
    if (status === 'proposal') location.hash = '/skills';
    else mark();
  };
  return <>
    <IconButton className="difm-icon-button difm-skill-mark" label={failure ? t(failure) : t(markLabel(status))}
      icon={status ? statusIcon[status] : 'thumb-up-line'} data-status={failure ? 'error' : status ?? 'none'}
      disabled={submitting || !actionable} onClick={click} />
    <span className="difm-visually-hidden" role="status">{status ? t(statusText[status]) : ''}</span>
  </>;
}

/**
 * A compact “this reply worked” control for the composer footer. Marking a run successful asks the
 * assistant to look for a reusable skill; the result shows in the icon and its tooltip.
 */
export function ChatSkillMark({ bridge, messages, conversationId, busy }: {
  bridge?: SkillsBridge; messages: readonly ChatMessage[]; conversationId?: string; busy: boolean;
}) {
  const run = useMemo(() => latestRun(messages), [messages]);
  if (busy || !bridge || !conversationId || !run) return null;
  return <MarkButton key={run.runId} bridge={bridge} run={run} conversationId={conversationId} />;
}
