import type { Command, Risk } from '@difm/commands';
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
  workspace_select_section: ['navigation.selectSection'],
  note_rename: ['note.rename'],
  list_pending_action_items: ['actionItems.pending'],
  review_action_item: ['actionItems.review'],
  message_send: ['messaging.send'],
  message_status: ['messaging.receipt'],
};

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
    apply: async (input, { tool }) => {
      if (!tool) throw new Error('This command requires a chat run.');
      const context = { ...tool.context, input };
      const decision = policy.authorize({ ...context, tool: descriptor });
      if ((typeof decision === 'string' ? decision : await decision) !== 'allow') throw new Error('Command access denied.');
      context.signal.throwIfAborted();
      return jsonResult(await handler(context, tool.options));
    },
  });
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
  invoke_plugin_tool: 'plugin.callRead', control_plugin_tool: 'plugin.control',
  list_transcription_providers: 'library.transcriptionProviders', library_transcribe: 'library.transcribe',
  set_plugin_enabled: 'plugin.enable', note_append: 'note.append', save_plugin_notes: 'plugin.saveNotes', save_plugin_improvement: 'plugin.saveImprovement',
  list_task_types: 'task.types', list_tasks: 'task.list', read_task: 'task.get', create_task: 'task.create', update_task_step: 'task.setStep',
};
export const legacyKeywords = Object.fromEntries(Object.entries(names).map(([old, [id]]) => [id, old.replaceAll('_', ' ')]));
