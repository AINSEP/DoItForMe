import { chatRun, command, jsonOutput } from './shared.ts';
import type { Claim } from '@difm/contracts';
import { ToolInputError } from '@jini-ai/core';
import { z } from 'zod';
import type { TaskPlugins } from '../core/ports.ts';
import { readTaskProgress, taskPlaybook } from '../adapters/task-runner-context.ts';
import type { TaskService } from '../adapters/tasks/service.ts';

export type TaskScopeLookup = (input: { runId: string }) => Claim | undefined;
export const taskToolIds = ['task_run_progress', 'task_run_skill', 'task_run_references', 'task_run_draft', 'task_run_complete'] as const;
const step = z.strictObject({ key: z.string().min(1).max(120), version: z.number().int().min(1) });
const text = z.string().trim().min(1).max(16_000);
type TaskRuntime = { tasks: TaskService; packages: TaskPlugins };

function taskRunCommand<S extends z.ZodType>({ id, description, input, activate, taskScope, risk, run }: {
  id: string; description: string; input: S; activate: (claim: Claim) => unknown; taskScope: TaskScopeLookup; risk: 'read' | 'local-reversible';
  run: (input: { claim: Claim; args: z.output<S>; runId: string }) => unknown;
}) {
  return command({ id, description, input, inputSchema: z.toJSONSchema(input), risk, output: jsonOutput,
    apply: async (args, caller) => {
      const { runId } = chatRun(caller);
      const claim = taskScope({ runId });
      if (!claim) throw new ToolInputError({ message: 'This tool is only available in a task run.' });
      activate(claim);
      return run({ claim, args, runId });
    },
  });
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
}) {
  const ports = { activate: tasks.runner.active, taskScope };
  return [
    taskRunCommand({ ...ports, id: 'taskRun.progress', input: z.strictObject({}), risk: 'read',
      description: 'Read the active task, ordered playbook steps, saved drafts, and available playbook skills.\nUse when: starting or resuming a task run and needing the current step key, attempt version, drafts, or skill list.\nDon\'t use when: reading a specific skill\'s text — use taskRun.skill instead; reading saved facts or answers — use taskRun.references instead; or saving work — use taskRun.draft or taskRun.complete instead.\nArguments: None (empty object {}).\nReturns: Task progress object including task details, type, playbook steps, saved drafts, current active step (key and attempt to pass as version), and skills array.\nSide effects: Marks the task claim active; does not modify task steps or drafts.\nFails when: Called outside an active task run (ToolInputError), input is invalid (INPUT), or command is unavailable (UNAVAILABLE).\nKeywords: task progress, current step, playbook status.\nExamples: "Where am I in this task?"; "Show me the steps and drafts saved so far."',
      run: ({ claim }) => {
        const progress = readTaskProgress({ id: claim.id, tasks });
        const playbook = taskPlaybook({ pluginId: progress.type.pluginId, packages });
        return { ...progress, current: tasks.runner.active(claim), skills: playbook?.skills.map(({ name }) => name) ?? [] };
      },
    }),
    taskRunCommand({ ...ports, id: 'taskRun.skill', input: z.strictObject({ name: z.string().min(1).max(120) }), risk: 'read',
      description: 'Read the effective installed instructions for one skill in the current task playbook plugin.\nUse when: you need the full text of a skill listed in taskRun.progress during a task run.\nDon\'t use when: listing available playbook skills — use taskRun.progress instead; or reading a skill outside a task run — use plugin.readFile or skill.read instead.\nArguments: name (exact skill name from taskRun.progress, 1-120 chars).\nReturns: {name, content} with skill text truncated to at most 16,000 characters.\nSide effects: Refreshes the active task claim; does not modify files or task state.\nFails when: Called outside a task run or the skill is not declared by the task playbook plugin (ToolInputError), or input is invalid (INPUT).\nKeywords: task skill, playbook instructions, read guide.\nExamples: "Read the instructions for this task\'s skill"; "Open the playbook guide for this step."',
      run: ({ claim, args, runId }) => readSkill({ claim, name: args.name, tasks, packages, runId }),
    }),
    taskRunCommand({ ...ports, id: 'taskRun.references', input: z.strictObject({}), risk: 'read',
      description: 'Read confirmed facts, saved answers, and site notes relevant to the active task.\nUse when: checking stored user facts, prior answers for the task type, or domain notes for task.sourceUrl during a task run.\nDon\'t use when: reading the task steps or drafts — use taskRun.progress instead; or reading playbook skill text — use taskRun.skill instead.\nArguments: None (empty object {}).\nReturns: {answers, facts, site} with up to 20 saved answers and 20 facts (each truncated to 800 chars) plus site notes for the task source hostname or null.\nSide effects: Refreshes the active task claim; does not modify saved references or task state.\nFails when: Called outside an active task run (ToolInputError) or input is invalid (INPUT).\nKeywords: task references, saved facts, site notes.\nExamples: "What saved facts apply to this task?"; "Check my previous answers and notes for this site."',
      run: ({ claim }) => readReferences({ id: claim.id, tasks }),
    }),
    taskRunCommand({ ...ports, id: 'taskRun.draft', risk: 'local-reversible', input: step.extend({ kind: z.string().trim().min(1).max(120), content: text }),
      description: 'Save a text draft artifact for the active task step.\nUse when: storing intermediate or reviewable text output for a playbook-declared artifact kind during a task run.\nDon\'t use when: marking the current step done, skipped, or needing input — use taskRun.complete instead; or checking the current key and version — use taskRun.progress instead.\nArguments: key (current step key from taskRun.progress), version (current step attempt integer >= 1), kind (artifact kind declared by the playbook), and content (non-empty text up to 16,000 chars).\nReturns: Draft record returned by tasks.runner.draft.\nSide effects: Saves the draft artifact on the current task; does not advance or complete the step.\nFails when: Called outside a task run (ToolInputError), input fails validation (INPUT), or undo is running (BUSY).\nKeywords: save draft, task artifact, write draft.\nExamples: "Save this text as a draft for the current step"; "Store my draft response on the task."',
      run: ({ claim, args }) => tasks.runner.draft({ ...claim, ...args }),
    }),
    taskRunCommand({ ...ports, id: 'taskRun.complete', risk: 'local-reversible', input: step.extend({
      outcome: z.enum(['done', 'skipped', 'needs-input']), notes: z.string().trim().min(1).max(2_000), evidence: z.string().trim().max(4_000).optional(),
    }), description: 'Record the outcome of the current task step and advance or stop the run.\nUse when: finishing a task step as done, skipped, or needs-input with summary notes and optional source evidence.\nDon\'t use when: saving a text artifact without ending the step — use taskRun.draft instead; or checking the current step key and version — use taskRun.progress instead.\nArguments: key (current step key from taskRun.progress), version (current step attempt integer >= 1), outcome ("done" | "skipped" | "needs-input"), notes (1-2,000 chars), and optional evidence (up to 4,000 chars).\nReturns: {state, next} where next is the next active step when state is "running", or null when stopped.\nSide effects: Records the step outcome and stops the task run if state is no longer "running".\nFails when: Called outside a task run (ToolInputError), input fails validation (INPUT), or undo is running (BUSY).\nKeywords: complete step, finish task step, record outcome.\nExamples: "Mark this step done with my notes"; "Flag this step as needing my input and pause."',
    run: ({ claim, args, runId }) => {
      const { state } = tasks.runner.complete({ ...claim, ...args });
      if (state !== 'running') stop({ runId });
      return { state, next: state === 'running' ? tasks.runner.active(claim) : null };
    } }),
  ];
}
