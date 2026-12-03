import type { Claim } from '@difm/tasks';
import { ToolInputError, type ToolRegistration } from '@jini-ai/core';
import { z } from 'zod';
import type { PluginPackages } from './plugins/packages.ts';
import { readTaskProgress, taskPlaybook } from './task-runner-context.ts';
import type { TaskService } from './tasks/service.ts';

export type TaskScopeLookup = (input: { runId: string }) => Claim | undefined;
export const taskToolIds = ['task_run_progress', 'task_run_skill', 'task_run_references', 'task_run_draft', 'task_run_complete'] as const;
const step = z.strictObject({ key: z.string().min(1).max(120), version: z.number().int().min(1) });
const text = z.string().trim().min(1).max(16_000);
type TaskRuntime = { tasks: TaskService; packages: PluginPackages };

function taskTool<S extends z.ZodType>({ id, description, schema, tasks, taskScope, readOnly = false, run }: {
  id: typeof taskToolIds[number]; description: string; schema: S; tasks: TaskService; taskScope: TaskScopeLookup; readOnly?: boolean;
  run: (input: { claim: Claim; args: z.output<S>; runId: string }) => unknown | Promise<unknown>;
}): ToolRegistration {
  return {
    descriptor: { id, description, readOnly, inputSchema: z.toJSONSchema(schema) },
    policy: { authorize: ({ principal }) => principal.id === 'desktop-operator' ? 'allow' : 'deny' },
    handler: async ({ input, run: { id: runId } }) => {
      const claim = taskScope({ runId });
      if (!claim) throw new ToolInputError({ message: 'This tool is only available in a task run.' });
      const parsed = schema.safeParse(input);
      if (!parsed.success) throw new ToolInputError({ message: 'Provide valid task tool arguments.' });
      try {
        tasks.runner.active(claim);
        return await run({ claim, args: parsed.data, runId });
      } catch (error) {
        throw new ToolInputError({ message: error instanceof Error ? error.message : 'Task operation failed.' });
      }
    },
  };
}

function readReferences({ id, tasks }: { id: string; tasks: TaskService }) {
  const { task } = tasks.detail({ id });
  const domain = task.sourceUrl ? new URL(task.sourceUrl).hostname : undefined;
  const { references } = tasks;
  const answers = references.answers({ typeId: task.typeId }).slice(0, 20).map((entry) => ({ ...entry, answer: entry.answer.slice(0, 800) }));
  const facts = references.facts().slice(0, 20).map((entry) => ({ ...entry, value: entry.value.slice(0, 800) }));
  return { answers, facts,
    site: domain ? references.site({ domain }) : null };
}

async function readSkill({ claim, name, tasks, packages, runId }: TaskRuntime & { claim: Claim; name: string; runId: string }) {
  const { pluginId: id } = tasks.typeFor({ id: claim.id, actor: 'agent' });
  const file = taskPlaybook({ pluginId: id, packages })?.skills.find((skill) => skill.name === name)?.file;
  if (!file) throw new ToolInputError({ message: 'This skill is not in the task playbook plugin.' });
  const content = await packages.effectiveFile({ id, file, runId });
  tasks.runner.active(claim);
  return { name, content: content.slice(0, 16_000) };
}

export function buildTaskRunTools({ tasks, packages, taskScope, stop }: TaskRuntime & {
  taskScope: TaskScopeLookup; stop: (input: { runId: string }) => void;
}): ToolRegistration[] {
  const ports = { tasks, taskScope };
  return [
    taskTool({ ...ports, id: 'task_run_progress', schema: z.strictObject({}), readOnly: true,
      description: 'Read the current task, ordered playbook and saved drafts. Use the current key and attempt as version for draft and completion calls.',
      run: ({ claim }) => {
        const progress = readTaskProgress({ id: claim.id, tasks });
        const playbook = taskPlaybook({ pluginId: progress.type.pluginId, packages });
        return { ...progress, current: tasks.runner.active(claim), skills: playbook?.skills.map(({ name }) => name) ?? [] };
      },
    }),
    taskTool({ ...ports, id: 'task_run_skill', schema: z.strictObject({ name: z.string().min(1).max(120) }), readOnly: true,
      description: 'Read the effective installed text for one skill declared by the current task playbook plugin.',
      run: ({ claim, args, runId }) => readSkill({ claim, name: args.name, tasks, packages, runId }),
    }),
    taskTool({ ...ports, id: 'task_run_references', schema: z.strictObject({}), readOnly: true,
      description: 'Read confirmed facts, saved answers, and site notes relevant to this task.',
      run: ({ claim }) => readReferences({ id: claim.id, tasks }),
    }),
    taskTool({ ...ports, id: 'task_run_draft', schema: step.extend({ kind: z.string().trim().min(1).max(120), content: text }),
      description: 'Save a text draft to this task. Use an artifact kind declared by the playbook and the current step key and version.',
      run: ({ claim, args }) => tasks.runner.draft({ ...claim, ...args }),
    }),
    taskTool({ ...ports, id: 'task_run_complete', schema: step.extend({
      outcome: z.enum(['done', 'skipped', 'needs-input']), notes: z.string().trim().min(1).max(2_000), evidence: z.string().trim().max(4_000).optional(),
    }), description: 'Record the outcome of the current step with notes and optional source evidence. Stop if the result is no longer running.',
    run: ({ claim, args, runId }) => {
      const { state } = tasks.runner.complete({ ...claim, ...args });
      if (state !== 'running') stop({ runId });
      return { state, next: state === 'running' ? tasks.runner.active(claim) : null };
    } }),
  ];
}
