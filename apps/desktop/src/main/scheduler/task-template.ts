import type { JobContext } from '@difm/scheduler';
import { redactSecrets } from '@jini-ai/core';
import type { z } from 'zod';
import type { scheduledAgentInput } from '../../contracts/schedules.ts';
import type { Task, TaskType } from '../../contracts/tasks.ts';
import type { TaskService } from '../tasks/service.ts';
import type { bindJobBoard } from './job-board.ts';
import { generateLocalDraft } from './ollama.ts';

type Input = z.output<typeof scheduledAgentInput>;
type Ports = { tasks: TaskService; board: ReturnType<typeof bindJobBoard>; fetch: typeof globalThis.fetch };

export function templateFor({ tasks, templateId }: { tasks: TaskService; templateId: string }) {
  const { task } = tasks.detail({ id: templateId });
  const type = tasks.types.requireEnabled({ id: task.typeId });
  if (type.humanStatuses.includes('waiting-on-you')) throw new Error('This type requires you to move a task into review.');
  const kind = type.artifacts.find((value) => value.toLowerCase() !== 'pdf') ?? 'Scheduled draft';
  if (type.artifacts.length && !type.artifacts.includes(kind)) throw new Error('Choose a task template with a text draft kind.');
  return { task, type, kind };
}

function promptFor({ task, type, prompt, jobs }: { task: Task; type: TaskType; prompt: string; jobs: string[] }) {
  return [
    prompt, `Task type: ${type.name}`, `Template title: ${task.title}`,
    `Template fields: ${JSON.stringify(task.fields).slice(0, 1800)}`,
    ...jobs.length ? ['Public postings:', ...jobs.map((posting, index) => `${index + 1}. ${posting.slice(0, 350)}`)] : [],
  ].join('\n').slice(0, 7000);
}

export function bindScheduledTask({ tasks, board, fetch }: Ports) {
  return async ({ input, context }: { input: Input; context: JobContext }) => {
    const { templateId, prompt, model } = input;
    const { task, type, kind } = templateFor({ tasks, templateId });
    const postings = input.board ? await board({ scheduleId: context.scheduleId, board: input.board, signal: context.signal }) : undefined;
    context.check();
    if (postings && !postings.jobs.length) return { summary: 'No unseen postings on this board.' };
    const { id } = tasks.create({ input: { typeId: task.typeId, title: task.title, fields: task.fields, sourceUrl: task.sourceUrl }, actor: 'agent' });
    context.record({ text: `Created task ${id} from template ${templateId}.` });
    tasks.log({ input: { id, message: 'Created by a scheduled agent run.' } });
    const result = await generateLocalDraft({ model, prompt: promptFor({ task, type, prompt, jobs: postings?.jobs ?? [] }), context, fetch });
    context.check();
    const sources = postings ? `\n\nPublic board postings reviewed\n${postings.jobs.join('\n')}` : '';
    const content = redactSecrets({ input: result.text }).slice(0, Math.max(0, 16_000 - sources.length)) + sources;
    tasks.draft({ input: { id, kind, content } });
    tasks.update({ input: { id, status: 'waiting-on-you' }, actor: 'agent' });
    postings?.remember();
    const draft = result.partial ? 'Draft saved at the output token limit' : 'Draft saved for review';
    return { summary: `${draft} in Work → Inbox.` };
  };
}
