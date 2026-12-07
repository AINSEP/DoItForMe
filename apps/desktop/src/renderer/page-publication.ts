import type { AgentElementRole } from '@jini-ai/core/agent-handles';
import type { PublishedPageAction } from '@jini-ai/core/contracts/site/agentic-core';

const controls = {
  'settings-wrap-tabs': ['menu', 'checkbox'],
  'settings-execution-local': ['menu', 'button'],
  'settings-execution-byok': ['menu', 'button'],
  'settings-cli-help-claude': ['menu', 'button'],
  'settings-cli-help-codex': ['menu', 'button'],
  'settings-cli-help-antigravity': ['menu', 'button'],
  'calendar-new-event': ['menu', 'button'],
  'calendar-event-all-day': ['menu', 'checkbox'],
  'calendar-event-title': ['fill', 'field'],
  'calendar-event-start': ['fill', 'field'],
  'calendar-event-end': ['fill', 'field'],
  'calendar-event-notify': ['select', 'field'],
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
