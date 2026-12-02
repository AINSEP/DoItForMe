import { useT } from '@jini-ai/ui';
import { useMemo, useState } from 'react';
import type { ChatMessage } from '@jini-ai/chat';
import type { SkillLearningStatus, SkillsBridge } from '../../contracts/skills.ts';
import { useSkillsQuery } from '../pages/skills/SkillDialogs.tsx';
import '../pages/skills/skills.css';

const statusText: Record<SkillLearningStatus, string> = {
  reviewing: 'Marked successful. Looking for a reusable skill…',
  proposal: 'Marked successful. A skill proposal is ready.',
  'no-proposal': 'Marked successful. The assistant found no skill to propose.',
  failed: 'Marked successful. The skill review could not finish.',
  accepted: 'Marked successful. The proposed skill was accepted.',
  rejected: 'Marked successful. The proposed skill was rejected.',
};

type Choice = { runId: string; replyId?: string; label: string };

function completedRuns(messages: readonly ChatMessage[]): Choice[] {
  let label = '';
  let replyId: string | undefined;
  const choices: Choice[] = [];
  for (const message of messages) {
    if (message.role === 'user') {
      label = message.content.trim().slice(0, 80);
      replyId = 'reply-' + message.id;
    }
    if (message.role === 'assistant' && message.runId && message.runStatus === 'succeeded') {
      choices.push({ runId: message.runId, replyId, label: label || 'Assistant reply' });
    }
  }
  return choices.reverse().slice(0, 20);
}

function MarkedStatus({ status }: { status?: SkillLearningStatus | null }) {
  const t = useT();
  if (!status) return null;
  return <><p role="status">{statusText[status]}</p>{status === 'proposal' && <a href="#/skills">{t('Open Skills')}</a>}</>;
}

function MarkRun({ bridge, runId, replyId, conversationId }: { bridge: SkillsBridge; runId: string; replyId?: string; conversationId: string }) {
  const t = useT();
  const request = useMemo(() => ({ action: 'status' as const, runId, replyId, conversationId }), [runId, replyId, conversationId]);
  const state = useSkillsQuery<SkillLearningStatus | null>({ bridge, request });
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const status = state?.value;
  const failure = error || state?.error;
  const mark = () => {
    setSubmitting(true);
    setError('');
    void bridge.request({ action: 'mark', runId, replyId, conversationId })
      .catch((cause: unknown) => setError(cause instanceof Error ? cause.message : 'Could not mark this run successful.'))
      .finally(() => setSubmitting(false));
  };
  const canMark = state && (!status || status === 'failed');
  return <>
    {canMark && <button className="difm-button" type="button" disabled={submitting} onClick={mark}>
      {status === 'failed' ? t('Retry skill review') : t('Mark successful')}
    </button>}
    <MarkedStatus status={status} />
    {failure && <p role="alert">{failure}</p>}
  </>;
}

export function ChatSkillFeedback({ bridge, messages, conversationId }: {
  bridge: SkillsBridge; messages: readonly ChatMessage[]; conversationId: string;
}) {
  const t = useT();
  const choices = useMemo(() => completedRuns(messages), [messages]);
  const [selection, select] = useState('');
  const chosen = choices.find(({ runId }) => runId === selection) ?? choices[0];
  if (!chosen) return null;
  return <div className="difm-skill-feedback">
    {choices.length > 1 && <label>{t('Reply')}<select value={chosen.runId} onChange={(event) => select(event.target.value)}>
      {choices.map(({ runId, label }) => <option key={runId} value={runId}>{label}</option>)}
    </select></label>}
    <MarkRun key={chosen.runId} bridge={bridge} runId={chosen.runId} replyId={chosen.replyId} conversationId={conversationId} />
  </div>;
}
