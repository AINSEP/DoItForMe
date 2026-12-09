import { priorFailure } from '../composition/diagnostics/dispatcher.ts';
import { CommandApprovalError, CommandRefusal, type CommandInfo } from '@difm/commands';
import { ToolInputError, type ToolExecutionContext, type ToolExecutionOptions, type ToolRegistration } from '@jini-ai/core';
import { mergeKeywordMaps } from '@jini-ai/registry/tool-catalog-builder';
import { z } from 'zod';
import { selectedSkillName } from '../composition/bridges/extensions-adapters.ts';
import { desktopCatalog } from './catalog.ts';
import { legacyAliases, legacyKeywords, normalizeCommandInput } from './aliases.ts';
import type { CommandCaller, DesktopRegistry } from './service.ts';
import { argumentError, firstCallRecovery, supportsFirstCall, commandError, missingLocalCalendar, unavailableCommand, unknownCommand, writeThroughRead } from './tool-errors.ts';

import { commandToolIds, usesDifmTabTools, type ScopedCommandContext } from '@difm/contracts';
export { commandToolIds };
type ToolId = typeof commandToolIds[number];
type Scope = (input: { runId: string }) => ScopedCommandContext | null;
const identifier = z.string().trim().min(1).max(100)
  .describe('A command ID from search_commands, such as "task.list" or "note.create".');
const target = z.strictObject({ command: identifier });
const canonicalOperation = target.extend({ input: z.record(z.string(), z.unknown()).default({})
  .describe('The command’s arguments as an object. Use {} when it takes none.') });
const flatFirstCall = z.looseObject({ command: identifier, input: z.never().optional() })
  .refine(({ command }) => supportsFirstCall(command))
  .transform(({ command, input: _input, ...args }) => ({ command, input: args }));
export const operation = z.union([canonicalOperation, flatFirstCall]);
// Lenient on purpose: an empty or extra-keyed search still lists commands instead of failing.
const search = z.object({
  query: z.string().max(240).default('').describe('A few words about the action or domain, such as "create task" or "skills". Leave empty to list commands.'),
  limit: z.number().int().min(1).max(40).default(15).describe('How many commands to return, 1 to 40.'),
});
const empty = z.object({});
const aliases = new Map(Object.entries(legacyAliases));
export const resolveCommandId = (id: string) => aliases.get(id) ?? id;

function recoverEnvelope(input: unknown, error: z.ZodError) {
  const command = z.object({ command: identifier }).safeParse(input).data?.command;
  return command ? firstCallRecovery(command, error) : undefined;
}

function surfaceTool<S extends z.ZodType>(id: ToolId, description: string, input: S, run: (
  data: z.output<S>, context: ToolExecutionContext, options?: ToolExecutionOptions,
) => unknown): ToolRegistration {
  return {
    descriptor: { id, description, inputSchema: z.toJSONSchema(Object.is(input, operation) ? canonicalOperation : input, { io: 'input' }), readOnly: id !== 'invoke' && id !== 'undo' },
    policy: { authorize: ({ principal }) => principal.id === 'desktop-operator' ? 'allow' : 'deny' },
    handler: async (context, options) => {
      const parsed = input.safeParse(context.input ?? {});
      if (!parsed.success) {
        const recovery = Object.is(input, operation) ? recoverEnvelope(context.input, parsed.error) : undefined;
        if (recovery) return recovery;
        throw new ToolInputError({ message: argumentError(id, parsed.error) });
      }
      try { return await run(parsed.data, context, options); }
      catch (error) {
        if (error instanceof CommandApprovalError) return { status: error.status, message: error.message, started: false };
        if (error instanceof ToolInputError || priorFailure(error)) throw error;
        throw new ToolInputError({ message: commandError(error, (parsed.data as { command?: unknown }).command) });
      }
    },
  };
}

const taskTurnCommands = new Set([
  'taskRun.progress', 'taskRun.skill', 'taskRun.references', 'taskRun.draft', 'taskRun.complete', 'integration.call', 'integration.listTools',
]);
const phoneCommands = new Set(['web.fetch', 'integration.listTools', 'integration.call', 'phone.saveAttachment']);

const pluginReads = new Set(['plugin.search', 'plugin.describe', 'plugin.readFile', 'plugin.readNotes', 'plugin.load', 'plugin.searchLocal', 'skill.read']);
const backgroundReads = new Set([...pluginReads, 'library.search', 'library.get']);
const scheduledScheduleCommands = new Set(['schedule.history', 'schedule.openRun']);
const notificationInboxCommands = new Set(['notification.inbox', 'notification.open', 'notification.read', 'notification.retry', 'notification.setOpen']);
const historyCommands = new Set(['activity.list', 'undo.target']);

function isBackground(scope: ScopedCommandContext) {
  return Boolean(scope.scheduled || scope.channelMessage);
}

export function isInteractiveChat(scope: ScopedCommandContext | null) {
  return Boolean(scope?.libraryChatId && scope.toolProfile === 'full' && !scope.task && !scope.phone
    && !scope.skillLearning && !scope.ocrVision && !isBackground(scope));
}

function phoneAllowed(id: string, info: CommandInfo) {
  return phoneCommands.has(id) || info.background === true || pluginReads.has(id);
}

// Task, phone and background runs each have a closed allowlist.
function restrictedRun(scope: ScopedCommandContext, id: string, info: CommandInfo) {
  if (historyCommands.has(id)) return isInteractiveChat(scope);
  if (scope.task) return taskTurnCommands.has(id);
  if (scope.phone) return phoneAllowed(id, info);
  if (scope.scheduled && id.startsWith('schedule.') && !scheduledScheduleCommands.has(id)) return false;
  return isBackground(scope) ? scope.toolProfile === 'full' && (info.background === true || backgroundReads.has(id)) : undefined;
}

const restrictedToOtherRuns = (id: string) => id === 'phone.saveAttachment' || (id.startsWith('taskRun.') && taskTurnCommands.has(id));

const pageControls = new Set(['get_page_context', 'page.find_elements', 'page.click', 'page.fill', 'page.select_option', 'page.scroll_to', 'page.highlight']);
pageControls.add('page.context');

function desktopContextAvailable(scope: ScopedCommandContext, id: string) {
  if (notificationInboxCommands.has(id)) return Boolean(scope.pageControl && isInteractiveChat(scope));
  return !pageControls.has(id) || Boolean(scope.pageControl);
}

function browserCommand(scope: ScopedCommandContext, id: string) {
  if (id.startsWith('tab.')) return usesDifmTabTools(scope.browserControl);
  if (id === 'browser.control_status') return scope.browserChat === true;
  if (id.startsWith('logins.')) return scope.browserChat === true;
  return undefined;
}

function allowed(scope: ScopedCommandContext | null, id: string, info: CommandInfo) {
  if (!scope || info.uiOnly) return false;
  const restricted = restrictedRun(scope, id, info);
  if (restricted !== undefined) return restricted;
  const browser = browserCommand(scope, id);
  if (browser !== undefined) return browser;
  if (restrictedToOtherRuns(id)) return false;
  if (scope.toolProfile === 'skills') return id === 'skill.read' || id === 'plugin.readFile';
  if (scope.toolProfile === 'memory') return /^(memory|library|pdf|sheet|web|weather)\./u.test(id);
  return scope.toolProfile === 'full' && desktopContextAvailable(scope, id);
}

const commandAvailable = (scope: ScopedCommandContext | null, info: CommandInfo, allowCommand?: (id: string) => boolean) =>
  allowCommand?.(info.id) !== false && allowed(scope, info.id, info);

/** Metadata-only, unpaginated view of the same command access policy used by the chat tools. */
export function listCommandAvailability(registry: DesktopRegistry, scope: ScopedCommandContext | null, allowCommand?: (id: string) => boolean) {
  return registry.list().map((info) => ({ name: info.id, available: commandAvailable(scope, info, allowCommand) }));
}

/** Agent-plugin guidance for a command whose info lists guidanceCapabilities. Fail-open: no guidance on error. */
export type CommandGuidance = (input: { runId: string; command: string; capabilities: readonly string[]; signal?: AbortSignal }) => Promise<string>;

async function withGuidance(result: unknown, guidance: () => Promise<string>) {
  const output: unknown = await result;
  const text = await guidance().catch(() => '');
  if (!text) return output;
  return output && typeof output === 'object' && !Array.isArray(output) ? { ...output, agentPluginGuidance: text } : { result: output, agentPluginGuidance: text };
}

type Suggest = (query: string, permitted: (id: string) => boolean) => string[];

export function recoverCommandInput(command: string, error: unknown) {
  if (error instanceof z.ZodError) return firstCallRecovery(command, error);
  if ((error instanceof CommandRefusal && error.code === 'INPUT') || priorFailure(error)?.error.code === 'DIFM_INPUT') {
    return firstCallRecovery(command);
  }
}

async function withInputErrors(info: CommandInfo, run: () => unknown) {
  try { return await run(); }
  catch (error) {
    const recovery = recoverCommandInput(info.id, error);
    if (recovery) return recovery;
    if (error instanceof z.ZodError) throw new ToolInputError({ message: commandError(error, info.id, info.inputSchema) });
    throw error;
  }
}

function session({ scopeOf, registry, suggest, context, options, guidance, allowCommand }: {
  scopeOf: Scope; registry: DesktopRegistry; suggest: Suggest;
  context: ToolExecutionContext; options?: ToolExecutionOptions; guidance?: CommandGuidance; allowCommand?: (id: string) => boolean;
}) {
  const scope = scopeOf({ runId: context.run.id });
  const permitted = (id: string) => {
    const info = registry.describe(id);
    return Boolean(info && commandAvailable(scopeOf({ runId: context.run.id }), info, allowCommand));
  };
  const caller: CommandCaller = {
    actor: 'agent', origin: 'ai-run', scope: scope?.libraryChatId ?? context.run.id, turn: context.run.id,
    signal: context.signal, skill: selectedSkillName(scope?.memoryQuery ?? ''), chatScope: scope ?? undefined, timeZone: scope?.workspace?.timeZone, tool: { context, options },
    historyAccess: isInteractiveChat(scope) ? permitted : undefined,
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
      if (!info) {
        const missing = missingLocalCalendar(id);
        if (missing) return missing;
        throw new Error(unknownCommand(command, suggest(command, permitted)));
      }
      if (!permitted(id)) throw new Error(unavailableCommand(id));
      if (readOnly && info.risk !== 'read') throw new Error(writeThroughRead(id));
      scope?.phone?.check();
      scope?.reportCommand?.(id);
      return withInputErrors(info, () => guided(registry.invoke(id, normalizeCommandInput(id, input, command), caller), id, info.guidanceCapabilities));
    },
    undo: () => {
      if (!caller.historyAccess) throw new Error('Undo is available in an interactive chat.');
      return registry.undo(caller, caller.historyAccess);
    },
  };
}

function humanStepFor(info: CommandInfo | null, scope: ScopedCommandContext | null, permitted: (id: string) => boolean) {
  if (!info?.uiOnly || scope?.toolProfile !== 'full' || restrictedRun(scope, info.id, info) !== undefined) return;
  const humanStep = info.humanStep ?? { reason: 'transport', hint: `Use the workspace UI. ${info.description}` };
  const { assistedBy, ...hint } = humanStep;
  return { id: info.id, uiOnly: true, humanStep: { ...hint, ...(assistedBy && permitted(assistedBy) ? { assistedBy } : {}) } };
}

const desktopKeywords = { get_page_context: 'current workspace route tab visible selection selected slide PDF page task note Library filters sidebar navigation folder tree width', 'task.update': 'update task set status', 'note.update': 'edit save replace note',
  'calendar.create': 'add this to my calendar put on calendar schedule a call book appointment dentist lunch meeting event tomorrow Friday next Monday agenda',
  'activity.list': 'activity audit history what did you change recent changes today last hour tool attempts',
  'undo.target': 'undo that last change can revert roll back previous turn inverse preview',
  'settings.set': 'switch application interface language English Spanish locale theme dark light sidebar collapse expand pin unpin icon rail navigation folder tree resize width wider narrower tab wrapping chat history',
  'sidebar.list': 'read sidebar navigation section page order identifiers',
  'sidebar.move': 'reorder rearrange sidebar navigation move Files above Tasks Work Office Custom drag sort before after',
  'sidebar.reset': 'restore reset default sidebar section page ordering',
  'notification.inbox': 'recent notifications unread alerts bell',
  'notification.read': 'mark notifications read clear unread count',
  'notification.setOpen': 'open close show hide notification bell popover',
  'notification.save': 'turn notifications on off alerts quiet hours do not disturb',
  'notification.permission': 'check OS desktop notification banner authorization system permission status',
  'notification.openSettings': 'open OS notifications allow banners macOS Windows operating system',
  'feed.read': 'read public RSS Atom JSON feed page preview new posts',
  'watch.create': 'watch subscribe monitor alerts notify new posts recurring interval feed run now',
  'watch.list': 'list saved watches sources new posts alerts IDs active paused checks',
  'watch.run_now': 'check watch now new posts immediate alerts feed baseline dedupe',
  'notification.test': 'show notification bell send test alert demo preview immediately',
  'visualization.change': 'edit rename delete remove restore duplicate pin saved chart graph playground',
  'schedule.openRun': 'open exact schedule result run history cursor detail',
  'trash.list': 'trash recycle bin recently deleted yesterday find lost file',
  'trash.restore': 'undelete recover restore bring back deleted doc note task chat',
  'trash.purge': 'permanently delete selected trash item', 'trash.empty': 'empty clear all trash bin',
  'plugin.list': 'list all every installed enabled disabled available plugins inventory which plugins status',
  'pdf.list': 'list find search my PDFs PDF documents files pages needs signature signing status Office',
  'pdf.open': 'open show view PDF document viewer page sign review',
  'pdf.rename': 'rename PDF file name title',
  'pdf.import': 'import add upload PDF from path folder chat attachment',
  'pdf.detect_sign_fields': 'detect find signature sign here fields PDF signing draft needs my signature',
  'pdf.add_field': 'add place signature initials date text field PDF signing page last page',
  'pdf.add_fields': 'add place several recurring signature initials date fields on every page',
  'pdf.find_text': 'PDF layout bounds position coordinates find text underscore blank signature rule line anchors',
  'pdf.signing_state': 'read PDF signing draft fields IDs revision signer names completion',
  'pdf.view_state': 'read current PDF viewer page zoom find signing tab',
  'pdf.set_view': 'go to PDF page next previous navigate zoom fit show find signing tab',
  'pdf.set_signer': 'set signer name choose assigned signer for PDF signing',
  'pdf.update_field': 'move resize edit assign change signer or required signing field',
  'pdf.remove_field': 'remove delete empty PDF signing field',
  'pdf.start_signing': 'start open prepare signer guided signing PDF',
  'pdf.finish_signing': 'finish finalize save signed PDF certificate approval',
  'skill.create': 'create new make save add skill from this chat reusable procedure workflow SKILL.md learn weekly review' };

function commandCatalog({ registry, installedKeywords, keywords }: { registry: DesktopRegistry; installedKeywords: () => Record<string, string>[]; keywords?: Record<string, string> }) {
  return desktopCatalog({ list: () => registry.list().map(({ id, description, inputSchema, outputSchema, risk }) =>
      ({ id, description, inputSchema, outputSchema, readOnly: risk === 'read' })),
    keywords: () => mergeKeywordMaps({ maps: [
      { ...legacyKeywords, ...desktopKeywords, ...keywords },
      ...installedKeywords().map((declaration) => Object.fromEntries(Object.entries(declaration).flatMap(([raw, words]) => {
        const id = resolveCommandId(raw);
        return registry.describe(id) ? [[id, words]] : [];
      }))),
    ] }) });
}

export function buildCommandTools({ registry, scopeOf, installedKeywords, guidance, keywords, allowCommand }: {
  registry: DesktopRegistry; scopeOf: Scope; installedKeywords: () => Record<string, string>[]; guidance?: CommandGuidance;
  keywords?: Record<string, string>; allowCommand?: (id: string) => boolean;
}) {
  const catalog = commandCatalog({ registry, installedKeywords, keywords });
  const suggest: Suggest = (query, permitted) => catalog.search({ query: query.replace(/[._-]+/gu, ' ') }, { limit: 40 })
    .map(({ id }) => id).filter(permitted).slice(0, 3);
  const access = (context: ToolExecutionContext, options?: ToolExecutionOptions) => session({ registry, scopeOf, suggest, context, options, guidance, allowCommand });
  const read = (data: z.infer<typeof operation>, context: ToolExecutionContext, options?: ToolExecutionOptions) => access(context, options).invoke(data, true);
  const summary = ({ id, description, risk, undoable }: CommandInfo) => ({ id, description, risk, undoable });
  return [
    surfaceTool('find', 'Run a read command (risk "read") that lists or searches records, such as task.list, note.search or skill.search. '
      + 'Send {"command": "<id>", "input": {...}}. Use invoke for commands that change data.', operation, read),
    surfaceTool('get', 'Run a read command for one record. Use the input field in its schema: task.get takes id, files.read takes key, and library.get takes reference. '
      + 'Send {"command": "<id>", "input": {...}}. Call describe_command if unsure.', operation, read),
    surfaceTool('search_commands', 'Find command IDs by a few words about the action or domain, such as "create task", "add to my calendar" or "skills". '
      + 'Send {"query": "..."}; send {} to list commands. Then call describe_command for a command\'s input schema.', search, ({ query, limit }, context) => {
      const { permitted } = access(context);
      const all = registry.list().filter(({ id }) => permitted(id));
      if (!query.trim()) return all.slice(0, limit).map(summary);
      const byId = new Map(all.map((info) => [info.id, info]));
      return catalog.search({ query }, { limit: registry.list().length }).flatMap(({ id }) => {
        const info = byId.get(id);
        return info ? [summary(info)] : [];
      }).slice(0, limit);
    }),
    surfaceTool('describe_command', 'Get a command’s schemas, risk and example, or its human-step hint. Send {"command": "<id>"}.', target, ({ command }, context) => {
      const id = resolveCommandId(command);
      const { permitted } = access(context);
      if (permitted(id)) return registry.describe(id);
      const info = registry.describe(id);
      const humanStep = humanStepFor(info, scopeOf({ runId: context.run.id }), permitted);
      if (humanStep) return humanStep;
      const missing = !info && missingLocalCalendar(id);
      if (missing) return { found: false, ...missing };
      const message = info ? unavailableCommand(id) : unknownCommand(command, suggest(command, permitted));
      return { found: false, message };
    }),
    surfaceTool('invoke', 'Run one command by ID: send {"command": "<id>", "input": {...}} with input matching describe_command. '
      + 'Works for read and write commands. External writes and destructive changes ask the owner for approval first.', operation,
      (data, context, options) => access(context, options).invoke(data, false)),
    surfaceTool('undo', 'Undo reversible changes from the latest mutating turn in this chat. Use get with undo.target to preview. Report any skipped, stale or unavailable changes from the result.', empty, (_, context) => access(context).undo()),
  ];
}
