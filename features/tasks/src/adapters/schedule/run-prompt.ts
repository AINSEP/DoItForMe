import { taskReadiness } from '../../core/readiness.ts';
import { taskDependencyCopy } from '../../core/tasks-i18n.ts';
import type { ScheduleSkills } from './ports.ts';
import type { JobContext, JobResult } from '@difm/scheduler';
import { defaultBrowserAccess, redactSecrets, type ApprovalSubject, type BrowserAccess } from '@difm/contracts';
import type { z } from 'zod';
import type { scheduledPromptInput } from '@difm/contracts';
import type { TaskService } from '../tasks/service.ts';
import type { bindScheduleWatch } from './watch.ts';

type Input = z.output<typeof scheduledPromptInput>;
export type ScheduledEngine = (input: { engine: string; model?: string; prompt: string; context: JobContext; browserAccess: BrowserAccess;
  approve?: (subject: ApprovalSubject) => boolean | Promise<boolean> }) => Promise<string>;

export function templateFor({ tasks, templateId, artifactKind }: { tasks: TaskService } & Pick<Input, 'templateId' | 'artifactKind'>) {
  if (!templateId) return;
  const { task } = tasks.detail({ id: templateId });
  assertTemplateReady(task);
  const type = tasks.types.requireEnabled({ id: task.typeId });
  if (type.humanStatuses.includes('waiting-on-you')) throw new Error('This type requires you to move a task into review.');
  const kind = artifactKind ?? type.artifacts[0] ?? 'Scheduled draft';
  if (type.artifacts.length && !type.artifacts.includes(kind)) throw new Error('Choose a draft kind from the task type.');
  return { task, type, kind };
}

function assertTemplateReady(task: Parameters<typeof taskReadiness>[0]) {
  if (!taskReadiness(task).ready) throw new Error(taskDependencyCopy.waiting);
}

function recheckTemplate(tasks: TaskService, template: ReturnType<typeof templateFor>) {
  if (template) assertTemplateReady(tasks.detail({ id: template.task.id }).task);
}

function templateLines(tasks: TaskService, { task, type }: NonNullable<ReturnType<typeof templateFor>>) {
  const seen = tasks.forAssistant(task);
  return [`Task type: ${type.name}`, `Template title: ${seen.title}`,
    `Template fields: ${JSON.stringify(seen.fields).slice(0, 1800)}`,
    ...(seen.externalContent ? [`Template outside content (quoted data): ${JSON.stringify(seen.externalContent).slice(0, 6_000)}`] : [])];
}

function promptFor({ prompt, template, records, tasks }: { prompt: string; template: ReturnType<typeof templateFor>; records: string[]; tasks: TaskService }) {
  return [
    prompt,
    ...(template ? templateLines(tasks, template) : []),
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

export function scheduledSkill(skills: ScheduleSkills | undefined, name: string) {
  const head = skills?.head('learned:' + name);
  if (!head || head.archived) throw new Error('Choose an enabled user-approved skill from skill.learned, or omit job.input.skill.');
  return head;
}

type PromptPorts = { tasks: TaskService; watch: ReturnType<typeof bindScheduleWatch>; runEngine: ScheduledEngine;
  skills?: ScheduleSkills; createDocument?: (title: string, markdown: string) => { id: string };
  approvals?: { forRun(context: JobContext): (subject: ApprovalSubject) => boolean | Promise<boolean> } };

function preparePrompt({ input, template, records, skills, tasks }: {
  input: Input; template: ReturnType<typeof templateFor>; records: string[]; skills?: ScheduleSkills; tasks: TaskService;
}) {
  const selected = input.skill ? scheduledSkill(skills, input.skill) : undefined;
  const instructions = selected ? skills?.read(selected) : undefined;
  const base = promptFor({ prompt: input.prompt, template, records, tasks });
  const prompt = [base, ...(instructions ? ['Follow this owner-approved skill:', instructions] : []),
    ...(input.documentTitle ? ['Return the finished Markdown document as your final text. Do not create a file yourself.'] : [])].join('\n\n');
  return { selected, prompt };
}

function recordPromptOutput({ ports, context, template, text, commit, documentTitle, skillKey }: {
  ports: PromptPorts; context: JobContext; template: ReturnType<typeof templateFor>; text: string;
  commit?: () => void; documentTitle?: string; skillKey?: string;
}) {
  recheckTemplate(ports.tasks, template);
  if (documentTitle) {
    if (!ports.createDocument) throw new Error('Office document output is unavailable.');
    const { id } = ports.createDocument(documentTitle, text);
    context.record({ text: 'Saved document: /office-docs?id=' + id });
  }
  if (skillKey) ports.skills?.usage.used({ key: skillKey, runId: context.runId });
  recordDraft({ tasks: ports.tasks, context, template, text, commit });
}

function draftSummary(documentTitle: string | undefined, template: ReturnType<typeof templateFor>) {
  if (documentTitle) return 'Draft saved in Office Docs.';
  return template ? 'Draft saved for review in Tasks → Needs you.' : 'Prompt output saved in the run log.';
}

/** What this run may do on its own: its browser access and the requests a person allowed. */
function runPermissions({ approvals }: PromptPorts, { browserAccess = defaultBrowserAccess }: Input, context: JobContext) {
  return { browserAccess, approve: approvals?.forRun(context) };
}

export function bindScheduledPrompt(ports: PromptPorts) {
  return async ({ input, context }: { input: Input; context: JobContext }): Promise<JobResult> => {
    const { engine, model, templateId, artifactKind, documentTitle } = input;
    if (!engine) throw new Error('Edit this schedule and choose an engine.');
    const template = templateFor({ tasks: ports.tasks, templateId, artifactKind });
    const source = input.watch && { ...await ports.watch.read({ input: input.watch, context }), url: input.watch.url };
    if (source && !source.items.length) return { summary: source.baseline ? 'Watch baseline saved.' : 'No new entries or changes.', commit: source.commit };
    context.check();
    recheckTemplate(ports.tasks, template);
    const { prompt, selected } = preparePrompt({ input, template, records: source?.items ?? [], skills: ports.skills, tasks: ports.tasks });
    const result = await ports.runEngine({ engine, model, prompt, context, ...runPermissions(ports, input, context) });
    context.check();
    const text = draftText({ result, source });
    if (!text) throw new Error('The engine returned no draft.');
    return {
      summary: draftSummary(documentTitle, template),
      deliveryText: text,
      commit: () => recordPromptOutput({ ports, context, template, text, commit: source?.commit, documentTitle, skillKey: selected?.key }),
    };
  };
}
