import type { ChatMessage } from '@jini-ai/chat';
import { TodoCard, usePinnedTodos } from '@jini-ai/chat/react';
import type { useT } from '@jini-ai/ui';
import { useMemo } from 'react';
import '@jini-ai/chat/react/styles/todo-card.css';
import './chat-steps.css';

type StepsInput = { messages: readonly ChatMessage[]; useT: typeof useT; useSteps?: typeof useReplySteps };

/** Only the latest reply's plan counts, so a new message without one clears the list. */
function useReplySteps({ messages }: { messages: readonly ChatMessage[] }) {
  const reply = messages.findLast((message) => message.role === 'assistant');
  const current = useMemo(() => reply ? [reply] : [], [reply]);
  return usePinnedTodos({ messages: current });
}

/** The plan of the current reply, pinned above the composer while the transcript scrolls. */
export function ChatSteps({ messages, busy, useT: useTranslate, useSteps = useReplySteps }: StepsInput & { busy: boolean }) {
  const { todos, visible, dismiss } = useSteps({ messages });
  // Nothing at all without a plan: Jini hides the zone above the composer only while it is empty.
  if (!visible) return null;
  return <div className="difm-chat-steps">
    <TodoCard todos={todos} runStreaming={busy} onDismiss={dismiss} useTHook={useTranslate} />
  </div>;
}

/**
 * Says progress to screen readers. It stays mounted, outside the list, because a live region added together
 * with its text is often not read. The text changes only when a step does, so streaming words are silent.
 * It keeps the last count after a dismissal, which changes nothing and so says nothing.
 */
export function ChatStepsStatus({ messages, useT: useTranslate, useSteps = useReplySteps }: StepsInput) {
  const t = useTranslate();
  const { todos, total, completed, inProgress } = useSteps({ messages });
  const counts = { completed, total };
  let text = t('{completed} of {total} steps done', counts);
  if (todos.some((todo) => todo.status === 'stopped')) text = t('{completed} of {total} steps done, then stopped', counts);
  else if (inProgress) text = t('{completed} of {total} steps done. Now: {step}', { ...counts, step: inProgress.activeForm || inProgress.content });
  return <p className="difm-visually-hidden" role="status">{total ? text : ''}</p>;
}
