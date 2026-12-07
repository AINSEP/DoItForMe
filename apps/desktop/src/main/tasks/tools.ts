import { chatRun, command, jsonOutput } from '../commands/scoped.ts';
import { ToolInputError } from '@jini-ai/core';
import { z } from 'zod';
import { draftInput, eventInput, referenceScope, siteInput } from '../../contracts/tasks.ts';
import type { TaskService } from './service.ts';

function taskTool<S extends z.ZodType>({ id, description, input, risk, apply }: {
  id: string; description: string; input: S; risk: 'read' | 'local-reversible'; apply: (input: z.output<S>) => unknown;
}) {
  return command({ id, description, input, inputSchema: z.toJSONSchema(input), risk, output: jsonOutput,
    apply: (data, caller) => {
      chatRun(caller);
      try { return apply(data); }
      catch (error) { throw new ToolInputError({ message: error instanceof Error ? error.message : 'Task operation failed.' }); }
    },
  });
}

export function buildTaskTools({ tasks }: { tasks: TaskService }) {
  return [
    taskTool({ id: 'task.saveDraft', description: 'Save an artifact draft for review. Show the draft in chat as well.',
      input: draftInput, risk: 'local-reversible', apply: (input) => tasks.draft({ input }) }),
    taskTool({ id: 'task.log', description: 'Record an event and optional evidence on a task.',
      input: eventInput, risk: 'local-reversible', apply: (input) => tasks.log({ input }) }),
    taskTool({ id: 'task.answers', description: 'Read scoped and global saved answers plus user-authored facts and their sources.',
      input: referenceScope, risk: 'read', apply: (input) => {
        tasks.types.requireEnabled({ id: input.typeId });
        return { answers: tasks.references.answers(input), facts: tasks.references.facts() };
      } }),
    taskTool({ id: 'task.siteNotes', description: 'Read saved notes for a domain in the context of an enabled task type.',
      input: siteInput, risk: 'read', apply: ({ typeId, domain }) => {
        tasks.types.requireEnabled({ id: typeId });
        return tasks.references.site({ domain });
      } }),
  ];
}
