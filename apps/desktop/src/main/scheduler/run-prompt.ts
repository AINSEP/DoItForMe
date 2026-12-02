import type { JobContext, JobResult } from '@difm/scheduler';
import { redactSecrets } from '../../contracts/redaction.ts';
import type { z } from 'zod';
import type { scheduledPromptInput } from '../../contracts/schedules.ts';
import type { TaskService } from '../tasks/service.ts';
import type { bindScheduleWatch } from './watch.ts';

type Input = z.output<typeof scheduledPromptInput>;
export type ScheduledEngine = (input: { engine: string; model?: string; prompt: string; context: JobContext }) => Promise<string>;

export function templateFor({ tasks, templateId, artifactKind }: { tasks: TaskService } & Pick<Input, 'templateId' | 'artifactKind'>) {
  if (!templateId) return;
  const { task } = tasks.detail({ id: templateId });
  const type = tasks.types.requireEnabled({ id: task.typeId });
  if (type.humanStatuses.includes('waiting-on-you')) throw new Error('This type requires you to move a task into review.');
  const kind = artifactKind ?? type.artifacts[0] ?? 'Scheduled draft';
  if (type.artifacts.length && !type.artifacts.includes(kind)) throw new Error('Choose a draft kind from the task type.');
  return { task, type, kind };
}

function promptFor({ prompt, template, records }: { prompt: string; template: ReturnType<typeof templateFor>; records: string[] }) {
  return [
    prompt,
    ...(template ? [`Task type: ${template.type.name}`, `Template title: ${template.task.title}`,
      `Template fields: ${JSON.stringify(template.task.fields).slice(0, 1800)}`] : []),
    ...(records.length ? ['Watched source data:', JSON.stringify(records).slice(0, 4500)] : []),
  ].join('\n');
}

function draftText({ result, source }: { result: string; source?: { url: string; items: string[] } }) {
  const text = redactSecrets({ input: result.trim() });
  if (!text) return '';
  const appendix = source ? redactSecrets({ input: `\n\nWatched source — ${source.url}\n${source.items.join('\n')}` }).slice(0, 4500) : '';
  return text.slice(0, 16_000 - appendix.length) + appendix;
}

function recordDraft({ tasks, context, template, text, commit }: { tasks: TaskService; context: JobContext; template: ReturnType<typeof templateFor>; text: string; commit?: () => void }) {
  if (template) {
    const templateId = template.task.id;
    const { id } = tasks.createDraftFromTemplate({ templateId, kind: template.kind, content: text, commit });
    context.record({ text: `Created task ${id} from template ${templateId}.` });
    return;
  }
  for (let offset = 0; offset < text.length; offset += 500) context.record({ text: text.slice(offset, offset + 500) });
  commit?.();
}

export function bindScheduledPrompt({ tasks, watch, runEngine }: { tasks: TaskService; watch: ReturnType<typeof bindScheduleWatch>; runEngine: ScheduledEngine }) {
  return async ({ input, context }: { input: Input; context: JobContext }): Promise<JobResult> => {
    const { engine, model, prompt, templateId, artifactKind } = input;
    if (!engine) throw new Error('Edit this schedule and choose an engine.');
    const template = templateFor({ tasks, templateId, artifactKind });
    const source = input.watch && { ...await watch.read({ input: input.watch, context }), url: input.watch.url };
    if (source && !source.items.length) return { summary: source.baseline ? 'Watch baseline saved.' : 'No new entries or changes.', commit: source.commit };
    context.check();
    const result = await runEngine({ engine, model, prompt: promptFor({ prompt, template, records: source?.items ?? [] }), context });
    context.check();
    const text = draftText({ result, source });
    if (!text) throw new Error('The engine returned no draft.');
    return {
      summary: template ? 'Draft saved for review in Work → Inbox.' : 'Prompt output saved in the run log.',
      deliveryText: text,
      commit: () => { recordDraft({ tasks, context, template, text, commit: source?.commit }); },
    };
  };
}
