import type { AgentElementRole } from '@jini-ai/core/agent-handles';
import type { PublishedPageAction, PublishedPageElement } from '@jini-ai/core/contracts/site/agentic-core';
import { stickyId } from '@difm/contracts';

const controls = {
  'settings-wrap-tabs': ['menu', 'checkbox'],
  'settings-execution-local': ['menu', 'button'],
  'settings-execution-byok': ['menu', 'button'],
  'settings-cli-help-claude': ['menu', 'button'],
  'settings-cli-help-codex': ['menu', 'button'],
  'settings-cli-help-antigravity': ['menu', 'button'],
  'calendar-new-event': ['menu', 'button'],
  'calendar-source-event': ['menu', 'checkbox'],
  'calendar-source-task': ['menu', 'checkbox'],
  'calendar-source-schedule': ['menu', 'checkbox'],
  'calendar-event-all-day': ['menu', 'checkbox'],
  'calendar-event-title': ['fill', 'field'],
  'calendar-event-start': ['fill', 'field'],
  'calendar-event-end': ['fill', 'field'],
  'memory-kind': ['select', 'field'],
  'calendar-event-cancel': ['menu', 'button'],
  'task-edit': ['menu', 'button'],
  'task-due-date': ['fill', 'field'],
  'task-edit-cancel': ['menu', 'button'],
  'office-search': ['fill', 'field'],
  'office-rename-result': ['menu', 'button'],
  'office-name': ['fill', 'field'],
  'office-dialog-cancel': ['menu', 'button'],
} as const satisfies Record<string, readonly [PublishedPageAction, AgentElementRole]>;

export const workspacePagePublication = {
  revision: 'workspace-controls',
  elements: Object.entries(controls).map(([handle, [action]]) => ({ handle, action })),
};

/** Publish only reviewed controls. Saving uses the existing typed commands and approvals. */
export function agentControl(handle: keyof typeof controls, label: string) {
  return { 'data-agent-element': handle, 'data-agent-role': controls[handle][1], 'data-agent-label': label };
}

const stickyDraftControls = {
  text: ['fill', 'field'],
  discard: ['menu', 'button'],
} as const satisfies Record<string, readonly [PublishedPageAction, AgentElementRole]>;

export function stickyDraftControl(control: keyof typeof stickyDraftControls, { id, title }: { id: string; title: string }, label: string) {
  return { 'data-agent-element': `sticky-${control}-${id}`, 'data-agent-role': stickyDraftControls[control][1], 'data-agent-label': `${label} — ${title}` };
}

export function workspaceControlsFor(root: ParentNode) {
  const drafts: PublishedPageElement[] = [];
  for (const element of root.querySelectorAll('.jini-office-stickies [data-agent-element]')) {
    const handle = element.getAttribute('data-agent-element') ?? '';
    const match = /^sticky-(text|discard)-(.+)$/u.exec(handle);
    if (!match || !stickyId.safeParse({ id: match[2] }).success) continue;
    drafts.push({ handle, action: match[1] === 'text' ? stickyDraftControls.text[0] : stickyDraftControls.discard[0] });
  }
  return { ...workspacePagePublication, elements: [...workspacePagePublication.elements, ...drafts] };
}
