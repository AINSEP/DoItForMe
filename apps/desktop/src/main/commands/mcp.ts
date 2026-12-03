import type { CommandInfo } from '@difm/commands';
import { ToolInputError, type ToolExecutionContext, type ToolExecutionOptions, type ToolRegistration } from '@jini-ai/core';
import { mergeKeywordMaps } from '@jini-ai/registry/tool-catalog-builder';
import { z } from 'zod';
import type { DesktopRunScope } from '../desktop-agent-turn-policy.ts';
import { selectedSkillName } from '../skills/service.ts';
import { desktopCatalog } from './catalog.ts';
import { legacyAliases, legacyKeywords } from './aliases.ts';
import type { CommandCaller, DesktopRegistry } from './service.ts';

export const commandToolIds = ['find', 'get', 'search_commands', 'describe_command', 'invoke', 'undo'] as const;
type ToolId = typeof commandToolIds[number];
type Scope = (input: { runId: string }) => DesktopRunScope | null;
const identifier = z.string().min(1).max(100);
const target = z.strictObject({ command: identifier });
const operation = target.extend({ input: z.record(z.string(), z.unknown()) });
const search = z.strictObject({ query: z.string().max(240), limit: z.number().int().min(1).max(40).optional() });
const empty = z.strictObject({});
const aliases = new Map(Object.entries(legacyAliases));
export const resolveCommandId = (id: string) => aliases.get(id) ?? id;

function surfaceTool<S extends z.ZodType>(id: ToolId, description: string, input: S, run: (
  data: z.output<S>, context: ToolExecutionContext, options?: ToolExecutionOptions,
) => unknown): ToolRegistration {
  return {
    descriptor: { id, description, inputSchema: z.toJSONSchema(input), readOnly: id !== 'invoke' && id !== 'undo' },
    policy: { authorize: ({ principal }) => principal.id === 'desktop-operator' ? 'allow' : 'deny' },
    handler: async (context, options) => {
      try { return await run(input.parse(context.input), context, options); }
      catch (error) { throw new ToolInputError({ message: error instanceof Error ? error.message : 'The command failed.' }); }
    },
  };
}

const phoneCommands = new Set(['web.fetch', 'integration.listTools', 'integration.call', 'phone.saveAttachment']);

const pluginReads = new Set(['plugin.search', 'plugin.describe', 'plugin.readFile', 'plugin.readNotes', 'plugin.load', 'plugin.searchLocal', 'skill.read']);
const backgroundReads = new Set([...pluginReads, 'library.search', 'library.get']);
const scheduledScheduleCommands = new Set(['schedule.history', 'schedule.openRun']);

function isBackground(scope: DesktopRunScope) {
  return Boolean(scope.scheduled || scope.channelMessage);
}

function phoneAllowed(id: string, info: CommandInfo) {
  return phoneCommands.has(id) || info.background === true || pluginReads.has(id);
}

// Task, phone and background runs each have a closed allowlist.
function restrictedRun(scope: DesktopRunScope, id: string, info: CommandInfo) {
  if (scope.task) return /^(taskRun\.|integration\.(call|listTools)$)/u.test(id);
  if (scope.phone) return phoneAllowed(id, info);
  if (scope.scheduled && id.startsWith('schedule.') && !scheduledScheduleCommands.has(id)) return false;
  return isBackground(scope) ? scope.toolProfile === 'full' && (info.background === true || backgroundReads.has(id)) : undefined;
}

function allowed(scope: DesktopRunScope | null, id: string, info: CommandInfo) {
  if (!scope || info.uiOnly) return false;
  const restricted = restrictedRun(scope, id, info);
  if (restricted !== undefined) return restricted;
  if (/^(tab|logins)\./u.test(id)) return scope.browserChat === true;
  if (/^(taskRun|phone)\./u.test(id)) return false;
  if (scope.toolProfile === 'skills') return id === 'skill.read' || id === 'plugin.readFile';
  if (scope.toolProfile === 'memory') return /^(memory|library|pdf|sheet|web|weather)\./u.test(id);
  return scope.toolProfile === 'full';
}

/** Agent-plugin guidance for a command whose info lists guidanceCapabilities. Fail-open: no guidance on error. */
export type CommandGuidance = (input: { runId: string; command: string; capabilities: readonly string[]; signal?: AbortSignal }) => Promise<string>;

async function withGuidance(result: unknown, guidance: () => Promise<string>) {
  const output: unknown = await result;
  const text = await guidance().catch(() => '');
  if (!text) return output;
  return output && typeof output === 'object' && !Array.isArray(output) ? { ...output, agentPluginGuidance: text } : { result: output, agentPluginGuidance: text };
}

function session({ scopeOf, registry, context, options, guidance }: {
  scopeOf: Scope; registry: DesktopRegistry;
  context: ToolExecutionContext; options?: ToolExecutionOptions; guidance?: CommandGuidance;
}) {
  const scope = scopeOf({ runId: context.run.id });
  const caller: CommandCaller = {
    actor: 'agent', scope: scope?.libraryChatId ?? context.run.id, turn: context.run.id,
    signal: context.signal, skill: selectedSkillName(scope?.memoryQuery ?? ''), chatScope: scope ?? undefined, timeZone: scope?.workspace?.timeZone, tool: { context, options },
  };
  const permitted = (id: string) => {
    const info = registry.describe(id);
    return Boolean(info && allowed(scopeOf({ runId: context.run.id }), id, info));
  };
  const guided = (result: unknown, command: string, capabilities?: readonly string[]) => {
    if (!guidance || !capabilities?.length) return result;
    return withGuidance(result, () => guidance({ runId: context.run.id, command, capabilities, signal: context.signal }));
  };
  return {
    permitted,
    invoke: ({ command, input }: z.infer<typeof operation>, readOnly: boolean) => {
      const id = resolveCommandId(command);
      const info = registry.describe(id);
      if (!info || !permitted(id) || (readOnly && info.risk !== 'read')) throw new Error('This command is unavailable in the current run.');
      scope?.phone?.check();
      scope?.reportCommand?.(id);
      return guided(registry.invoke(id, input, caller), id, info.guidanceCapabilities);
    },
    undo: () => {
      if (!scope?.libraryChatId || scope.toolProfile !== 'full' || scope.task || isBackground(scope)) throw new Error('Undo is available in a full chat.');
      return registry.undo(caller, permitted);
    },
  };
}

export function buildCommandTools({ registry, scopeOf, installedKeywords, guidance }: {
  registry: DesktopRegistry; scopeOf: Scope; installedKeywords: () => Record<string, string>[]; guidance?: CommandGuidance;
}) {
  const catalog = desktopCatalog({ list: () => registry.list().map((info) => ({ ...info, readOnly: info.risk === 'read' })),
    keywords: () => mergeKeywordMaps({ maps: [
      { ...legacyKeywords, 'task.update': 'update task set status', 'note.update': 'edit save replace note',
        'settings.set': 'switch application interface language English Spanish locale theme dark light sidebar collapse expand tab wrapping chat history',
        'sidebar.list': 'read sidebar navigation section page order identifiers',
        'sidebar.move': 'reorder rearrange sidebar navigation move Files above Tasks Work Office Custom drag sort before after',
        'sidebar.reset': 'restore reset default sidebar section page ordering',
        'notification.save': 'turn notifications on off alerts quiet hours do not disturb',
        'visualization.change': 'edit rename delete remove restore duplicate pin saved chart graph playground',
        'schedule.openRun': 'open exact schedule result run history cursor detail',
        'trash.list': 'trash recycle bin recently deleted yesterday find lost file',
        'trash.restore': 'undelete recover restore bring back deleted doc note task chat',
        'trash.purge': 'permanently delete selected trash item', 'trash.empty': 'empty clear all trash bin' },
      ...installedKeywords().map((declaration) => Object.fromEntries(Object.entries(declaration).flatMap(([raw, words]) => {
        const id = resolveCommandId(raw);
        return registry.describe(id) ? [[id, words]] : [];
      }))),
    ] }) });
  const access = (context: ToolExecutionContext, options?: ToolExecutionOptions) => session({ registry, scopeOf, context, options, guidance });
  const read = (data: z.infer<typeof operation>, context: ToolExecutionContext, options?: ToolExecutionOptions) => access(context, options).invoke(data, true);
  const summary = ({ id, description, risk, undoable }: CommandInfo) => ({ id, description, risk, undoable });
  return [
    surfaceTool('find', 'Find records using a read command such as task.list, library.search or note.search.', operation, read),
    surfaceTool('get', 'Read a record by ID using a read command such as task.get or library.get.', operation, read),
    surfaceTool('search_commands', 'Search available commands by action or domain. An empty query lists commands.', search, ({ query, limit = 15 }, context) => {
      const { permitted } = access(context);
      const all = registry.list().filter(({ id }) => permitted(id));
      if (!query.trim()) return all.slice(0, limit).map(summary);
      const byId = new Map(all.map((info) => [info.id, info]));
      return catalog.search({ query }, { limit: registry.list().length }).flatMap(({ id }) => {
        const info = byId.get(id);
        return info ? [summary(info)] : [];
      }).slice(0, limit);
    }),
    surfaceTool('describe_command', 'Get the input schema, output schema and risk of a command.', target, ({ command }, context) => {
      const id = resolveCommandId(command);
      return access(context).permitted(id) ? registry.describe(id) : null;
    }),
    surfaceTool('invoke', 'Apply one command by ID. External writes and destructive changes require user approval.', operation,
      (data, context, options) => access(context, options).invoke(data, false)),
    surfaceTool('undo', 'Undo reversible changes from the latest mutating turn in this chat.', empty, (_, context) => access(context).undo()),
  ];
}
