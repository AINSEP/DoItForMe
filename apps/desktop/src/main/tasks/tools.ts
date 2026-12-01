import { ToolInputError, type ToolRegistration } from '@jini-ai/core';
import { z } from 'zod';
import { draftInput, eventInput, referenceScope, siteInput, stepInput,
  taskCreateInput, taskIdInput, taskListInput, taskUpdateInput } from '../../contracts/tasks.ts';
import type { TaskService } from './service.ts';

function taskTool<S extends z.ZodType>({ id, description, schema, readOnly = false, run }: {
  id: string; description: string; schema: S; readOnly?: boolean; run: (input: z.output<S>) => unknown;
}): ToolRegistration {
  return {
    descriptor: { id, description, readOnly, inputSchema: z.toJSONSchema(schema) },
    policy: { authorize: ({ principal }) => principal.id === 'desktop-operator' ? 'allow' : 'deny' },
    handler: async ({ input }) => {
      const parsed = schema.safeParse(input);
      if (!parsed.success) throw new ToolInputError({ message: parsed.error.issues[0]?.message ?? 'Invalid input.' });
      try { return run(parsed.data); }
      catch (error) { throw new ToolInputError({ message: error instanceof Error ? error.message : 'Task operation failed.' }); }
    },
  };
}

export function buildTaskTools({ tasks }: { tasks: TaskService }): ToolRegistration[] {
  const types = () => tasks.types.list().filter(({ enabled }) => enabled);
  return [
    taskTool({ id: 'list_task_types', description: 'Read enabled task types, fields, steps, labels and human gates.',
      schema: z.strictObject({}), readOnly: true, run: types }),
    taskTool({ id: 'list_tasks', description: 'List records of an enabled task type, optionally filtered by status or inbox.',
      schema: taskListInput.extend(referenceScope.shape), readOnly: true, run: (input) => {
        tasks.types.requireEnabled({ id: input.typeId });
        return tasks.list(input);
      } }),
    taskTool({ id: 'read_task', description: 'Read a task with its steps, drafts and activity.',
      schema: taskIdInput, readOnly: true, run: (input) => {
        tasks.typeFor({ ...input, actor: 'agent' });
        return tasks.detail(input);
      } }),
    taskTool({ id: 'create_task', description: 'Create a local task. Read the enabled task type definition first.',
      schema: taskCreateInput, run: (input) => tasks.create({ input, actor: 'agent' }) }),
    taskTool({ id: 'update_task', description: 'Update a local task. Field values are merged. Skipping requires a reason. The user records confirmed submissions.',
      schema: taskUpdateInput, run: (input) => tasks.update({ input, actor: 'agent' }) }),
    taskTool({ id: 'update_task_step', description: 'Track a step or request human input for a human-only step.',
      schema: stepInput, run: (input) => tasks.step({ input, actor: 'agent' }) }),
    taskTool({ id: 'save_task_draft', description: 'Save an artifact draft for review. Show the draft in chat as well.',
      schema: draftInput, run: (input) => tasks.draft({ input }) }),
    taskTool({ id: 'log_task_event', description: 'Record an event and optional evidence on a task.',
      schema: eventInput, run: (input) => tasks.log({ input }) }),
    taskTool({ id: 'read_task_answers', description: 'Read scoped and global saved answers plus user-authored facts and their sources.',
      schema: referenceScope, readOnly: true, run: (input) => {
        tasks.types.requireEnabled({ id: input.typeId });
        return { answers: tasks.references.answers(input), facts: tasks.references.facts() };
      } }),
    taskTool({ id: 'read_site_notes', description: 'Read saved notes for a domain in the context of an enabled task type.',
      schema: siteInput, readOnly: true, run: ({ typeId, domain }) => {
        tasks.types.requireEnabled({ id: typeId });
        return tasks.references.site({ domain });
      } }),
  ];
}
