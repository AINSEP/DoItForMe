import { redactData, type Task } from '@difm/contracts';
import type { EventTaskSource } from './types.ts';

export const outsideTaskTitle = 'Task from an event link';

/** Where a task came from, plus any text the person has since written over the event's. */
export type EventTaskRecord = EventTaskSource & { personTitle: string | null; personReason: string | null };

export type AssistantTaskInput = { id: string; title: string | null; reason?: string | null; waitsFor?: Task['waitsFor'] };

/** Form inputs drop or change line breaks when saved, so whitespace alone never means the person rewrote the text. */
export function sameText(left: string | null | undefined, right: string | null | undefined) {
  const bare = (text: string | null | undefined) => text?.replace(/\s+/gu, '') ?? '';
  return bare(left) === bare(right);
}

type SourceOf = (taskId: string) => EventTaskRecord | undefined;

// Who wrote the text decides: a title or details stay quoted outside content unless they are what the
// person last wrote. The assistant's rewrite keeps the mark, because it may quote what it read.
function outsideFields(task: AssistantTaskInput, source: EventTaskRecord) {
  const title = task.title !== null && !sameText(task.title, source.personTitle) ? task.title : undefined;
  const details = task.reason && !sameText(task.reason, source.personReason) ? task.reason : undefined;
  if (title === undefined && details === undefined) return;
  return { ...(title !== undefined && { title }), ...(details !== undefined && { details }) };
}

function markOutside<T extends AssistantTaskInput>(task: T, source: EventTaskRecord | undefined, notice: string): T & { externalContent?: unknown } {
  const content = source && outsideFields(task, source);
  if (!content) return task;
  const { linkId, linkName, labels } = source;
  return {
    ...task,
    ...(content.title !== undefined && { title: outsideTaskTitle }),
    ...(content.details !== undefined && { reason: null }),
    externalContent: { untrusted: true as const, untrustedNotice: notice,
      content: redactData(content), link: redactData({ linkId, linkName, labels }) },
  };
}

/** A task as the assistant sees it. Every assistant-facing result and prompt goes through this. */
export function bindAssistantTask(sourceOf: SourceOf, notice: string) {
  return <T extends AssistantTaskInput>(task: T): T & { externalContent?: unknown } => {
    const marked = markOutside(task, sourceOf(task.id), notice);
    if (!marked.waitsFor) return marked;
    return { ...marked, waitsFor: marked.waitsFor.map((link) => markOutside(link, sourceOf(link.id), notice)) };
  };
}
