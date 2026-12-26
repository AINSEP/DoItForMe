import { command, emptyInput, jsonOutput, type TaskCommandSink as DesktopRegistry } from './shared.ts';
import { taskHash, taskOpenInput } from '@difm/contracts';
import type { TaskService } from '../adapters/tasks/service.ts';

export function registerTaskNavigation({ registry, tasks, navigate }: { registry: DesktopRegistry; tasks: TaskService; navigate: (href: string) => void }) {
  registry.register(command({ output: jsonOutput, id: 'task.open', description: 'Navigate to a task detail view, All Tasks, a task type page, the Needs you inbox tab, reference data, or the Stickies board.\nUse when: The user asks to open or view tasks, a specific task, a filtered list/board view, Needs you (inbox: true), or the Stickies board (panel: "stickies") in the desktop UI.\nDon\'t use when: Reading task data in chat without changing the page — use task.list or task.get instead; reading which Tasks view is currently open — use task.context instead.\nArguments: Optional taskOpenInput fields: id (task UUID from task.list), typeId (task type ID from task.types), inbox (boolean for Needs you tab), panel (e.g. "stickies"), stickyId (from stickies.list), status, layout (list or board), and offset (for 50-task list pagination).\nReturns: Object { href } with the target hash route.\nSide effects: Navigates the desktop workspace to href for agent callers. Does not modify task or sticky records.\nFails when: Throws CommandRefusal with code INPUT on invalid arguments, Error if id or typeId does not exist or is disabled for the agent, BUSY while undoing, or UNAVAILABLE if disabled.\nKeywords: open tasks page, view task board, show stickies board. Examples: "Open the Needs you tab in Tasks"; "Show me my Stickies board".',
    input: taskOpenInput, risk: 'local-reversible', apply: (input, caller) => {
      const { actor } = caller;
      if (input.typeId) {
        if (actor === 'agent') tasks.types.requireEnabled({ id: input.typeId });
        else tasks.types.get({ id: input.typeId });
      }
      if (input.id) tasks.typeFor({ id: input.id, actor });
      const href = taskHash(input);
      if (actor === 'agent') {
        if (caller.chatScope?.openPage) caller.chatScope.openPage(href.slice(2));
        else navigate(href);
      }
      return { href };
    } }));
  registry.register(command({ output: jsonOutput, id: 'task.context', description: 'Read the currently open Tasks page state, active filters, selected task, and that task’s latest run and review.\nUse when: Checking what the user is currently viewing on the Tasks or task-type page (including Needs you tab filters and selected task execution state) at the start of a turn.\nDon\'t use when: Searching tasks across the database — use task.list instead; reading a specific task’s full steps and drafts by ID — use task.get instead; inspecting non-Tasks pages — use get_page_context instead.\nArguments: None (empty object {}).\nReturns: If not on a tasks or task-type page, { page: workspace.page ?? null }; otherwise the workspace context object, merged with runner execution/review view when a non-phone task recordId is selected.\nSide effects: None (read-only).\nFails when: Throws CommandRefusal with code INPUT on unexpected arguments, Error if the selected task’s type is disabled for the agent, or UNAVAILABLE if disabled.\nKeywords: current task page, selected task context, active task filters. Examples: "Which task do I have open right now?"; "Check the filters and latest run on the task I’m viewing".',
    input: emptyInput, risk: 'read', apply: (_, { actor, chatScope }) => {
      const workspace = chatScope?.workspace;
      if (!workspace || !['tasks', 'task-type'].includes(workspace.page)) return { page: workspace?.page ?? null };
      if (!workspace.recordId || workspace.phoneRunId) return workspace;
      tasks.typeFor({ id: workspace.recordId, actor });
      return { ...workspace, ...tasks.runner.view({ id: workspace.recordId }) };
    } }));
}
