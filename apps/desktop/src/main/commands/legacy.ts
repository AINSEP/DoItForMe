import type { Command, Inverse, Risk } from '@difm/commands';
import { ToolInputError, type ToolRegistration } from '@jini-ai/core';
import { z } from 'zod';
import type { ExternalMcp } from '../external-mcp.ts';
import { command, type CommandCaller } from './service.ts';

const names: Record<string, [id: string, risk?: Risk]> = {
  save_task_draft: ['task.saveDraft'],
  log_task_event: ['task.log'],
  read_task_answers: ['task.answers'],
  read_site_notes: ['task.siteNotes'],
  task_run_progress: ['taskRun.progress'],
  task_run_skill: ['taskRun.skill'],
  task_run_references: ['taskRun.references'],
  task_run_draft: ['taskRun.draft'],
  task_run_complete: ['taskRun.complete'],
  pdf_inspect: ['pdf.inspect'],
  pdf_fill_form: ['pdf.fill'],
  pdf_merge: ['pdf.merge', 'bulk'],
  pdf_split: ['pdf.split', 'bulk'],
  pdf_extract_text: ['pdf.extract'],
  library_search: ['library.search'],
  library_get: ['library.get'],
  library_save_artifact: ['library.import'],
  library_link: ['library.link'],
  sheet_inspect: ['sheet.inspect'],
  sheet_query: ['sheet.query'],
  sheet_save_result: ['sheet.saveResult'],
  note_search: ['note.search'],
  read_action_source: ['actionItems.readSource'],
  propose_action_items: ['actionItems.propose', 'bulk'],
  read_weekly_tasks: ['actionItems.weeklyTasks'],
  schedule_create: ['schedule.propose'],
  schedule_list: ['schedule.list'],
  schedule_pause: ['schedule.pause'],
  memory_search: ['memory.search'],
  memory_propose: ['memory.propose'],
  read_installed_plugin: ['plugin.readFile'],
  read_plugin_notes: ['plugin.readNotes'],
  credential_save: ['secrets.requestCredential', 'secret'],
  list_external_mcp_tools: ['integration.listTools'],
  call_external_mcp_tool: ['integration.call', 'external'],
  web_fetch: ['web.fetch'],
  weather_forecast: ['weather.forecast'],
  'view.catalog': ['view.catalog'],
  'view.get': ['view.get'],
  'view.place': ['view.place'],
  'view.update': ['view.update'],
  'page.create': ['page.create'], 'page.update': ['page.update'], 'page.rename': ['page.rename'],
  'page.undo': ['page.undo'], 'page.preview': ['page.preview'], 'page.pin': ['page.pin'], 'page.list': ['page.list'], 'page.manage': ['page.manage'],
  'template.search': ['template.search'], 'template.install': ['template.install'],
  'collection.list': ['collection.list'], 'collection.query': ['collection.query'], 'collection.write': ['collection.write'], 'widget.search': ['widget.search'],
  'doc.list': ['doc.list'], 'doc.create': ['doc.create'], 'doc.open': ['doc.open'], 'doc.read': ['doc.read'],
  'doc.insert': ['doc.insert'], 'doc.replace_section': ['doc.replace_section'], 'doc.rewrite_selection': ['doc.rewrite_selection'],
  'doc.format': ['doc.format'], 'doc.undo': ['doc.undo'],
  'doc.rename': ['doc.rename'], 'doc.duplicate': ['doc.duplicate'], 'doc.trash': ['doc.trash'],
  'sheet.list': ['sheet.list'], 'sheet.create': ['sheet.create'], 'sheet.open': ['sheet.open'], 'sheet.read_range': ['sheet.read_range'],
  'sheet.set_range': ['sheet.set_range'], 'sheet.add_rows': ['sheet.add_rows'], 'sheet.add_sheet': ['sheet.add_sheet'],
  'sheet.add_chart': ['sheet.add_chart'], 'sheet.recalc': ['sheet.recalc'], 'sheet.format': ['sheet.format'], 'sheet.undo': ['sheet.undo'],
  'sheet.rename': ['sheet.rename'], 'sheet.duplicate': ['sheet.duplicate'], 'sheet.trash': ['sheet.trash'],
  'media.read': ['media.read'], 'media.crop': ['media.crop'], 'media.rotate': ['media.rotate'], 'media.resize': ['media.resize'],
  'media.convert': ['media.convert'], 'media.rename': ['media.rename'], 'media.tag': ['media.tag'], 'media.undo': ['media.undo'],
  workspace_select_section: ['navigation.selectSection'],
  invoke_plugin_tool: ['plugin.callRead'],
  note_rename: ['note.rename'],
  list_pending_action_items: ['actionItems.pending'],
  review_action_item: ['actionItems.review'],
  message_send: ['messaging.send'],
  message_status: ['messaging.receipt'],
};

const recordedInverses = new WeakMap<object, Inverse>();
const reversible = new Set([
  'view.update', 'page.update', 'page.rename',
  'doc.create', 'doc.rename', 'doc.duplicate', 'doc.trash', 'doc.insert', 'doc.replace_section', 'doc.rewrite_selection', 'doc.format',
  'sheet.create', 'sheet.rename', 'sheet.duplicate', 'sheet.trash', 'sheet.set_range', 'sheet.add_rows', 'sheet.add_sheet', 'sheet.add_chart', 'sheet.recalc', 'sheet.format',
]);

export function withCommandUndo<T extends object>(output: T, inverse: Inverse) {
  recordedInverses.set(output, inverse);
  return output;
}

const sessionIds = new WeakMap<object, number>();
let sessionCount = 0;
const externalInput = z.object({ id: z.string(), tool: z.string() });

function target(mcp: ExternalMcp, raw: unknown) {
  const { id, tool } = externalInput.parse(raw);
  const connection = mcp.catalog({ id });
  const noGrant = () => new ToolInputError({ message: 'This MCP tool has no current grant.' });
  if (!connection) throw noGrant();
  const descriptor = connection.tools.find(({ name }) => name === tool);
  if (!descriptor) throw noGrant();
  const grant = connection.grantFor(descriptor);
  if (!grant || (grant === 'write' && !connection.session)) throw noGrant();
  const { session } = connection;
  if (session && !sessionIds.has(session)) sessionIds.set(session, ++sessionCount);
  return { grant, revision: JSON.stringify([session && sessionIds.get(session), grant, descriptor, mcp.credentialRef({ id })]) };
}

export function jsonResult(value: unknown): z.infer<ReturnType<typeof z.json>> {
  return JSON.parse(JSON.stringify(value ?? null));
}

export function legacyCommand(registration: ToolRegistration, mcp: ExternalMcp): Command<CommandCaller> | undefined {
  const { descriptor, policy, handler } = registration;
  const known = names[descriptor.id];
  if (!known) return undefined;
  const [id, explicitRisk] = known;
  const inputSchema = z.record(z.string(), z.unknown()).parse(descriptor.inputSchema);
  const external = id === 'integration.call';
  const definition = command({
    id, description: descriptor.description ?? id, inputSchema,
    input: z.json(), output: z.json(), risk: explicitRisk ?? (descriptor.readOnly ? 'read' : 'local-reversible'),
    ...(external ? {
      riskFor: (input: unknown) => target(mcp, input).grant === 'read' ? 'read' as const : 'external' as const,
      revision: (input: unknown) => target(mcp, input).revision,
    } : {}),
    apply: async (input, caller) => {
      const result = await call(input, caller);
      return jsonResult(result);
    },
  });
  async function call(input: unknown, { tool }: CommandCaller) {
    if (!tool) throw new Error('This command requires a chat run.');
    const context = { ...tool.context, input };
    const decision = policy.authorize({ ...context, tool: descriptor });
    if ((typeof decision === 'string' ? decision : await decision) !== 'allow') throw new Error('Command access denied.');
    context.signal.throwIfAborted();
    return handler(context, tool.options);
  }
  if (reversible.has(id)) return {
    info: { ...definition.info, undoable: true },
    prepare: (input, caller) => {
      const prepared = definition.prepare(input, caller);
      return { ...prepared, apply: async () => {
        const value = await call(z.json().parse(input), caller);
        const inverse = value && typeof value === 'object' ? recordedInverses.get(value) : undefined;
        return { output: jsonResult(value), inverse };
      } };
    },
  };
  if (!external) return definition;
  return { ...definition, prepare: (input, caller) => {
    const prepared = definition.prepare(input, caller);
    const expected = prepared.revision();
    return { ...prepared, apply: () => {
      if (prepared.revision() !== expected) throw new Error('The external connection or grant changed.');
      return prepared.apply();
    } };
  } };
}

export const legacyAliases = {
  ...Object.fromEntries(Object.entries(names).map(([old, [id]]) => [old, id])),
  set_plugin_enabled: 'plugin.enable', note_append: 'note.append', save_plugin_notes: 'plugin.saveNotes', save_plugin_improvement: 'plugin.saveImprovement',
  list_task_types: 'task.types', list_tasks: 'task.list', read_task: 'task.get', create_task: 'task.create', update_task_step: 'task.setStep',
};
export const legacyKeywords = Object.fromEntries(Object.entries(names).map(([old, [id]]) => [id, old.replaceAll('_', ' ')]));
