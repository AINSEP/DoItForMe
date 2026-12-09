import { priorFailure } from '../composition/diagnostics/dispatcher.ts';
import { CommandApprovalError, CommandRefusal, type CommandInfo } from '@difm/commands';
import { ToolInputError, type ToolExecutionContext, type ToolExecutionOptions, type ToolRegistration } from '@jini-ai/core';
import { mergeKeywordMaps } from '@jini-ai/registry/tool-catalog-builder';
import { z } from 'zod';
import { selectedSkillName } from '../composition/bridges/extensions-adapters.ts';
import { legacyAliases, legacyKeywords, normalizeCommandInput } from './aliases.ts';
import type { CommandCaller, DesktopRegistry } from './service.ts';
import { argumentError, fieldCorrections, supportsFirstCall, commandError, missingLocalCalendar, unavailableCommand, unknownCommand } from './tool-errors.ts';

import { commandToolIds, usesDifmTabTools, type ScopedCommandContext } from '@difm/contracts';
export { commandToolIds };
type ToolId = typeof commandToolIds[number];
type Scope = (input: { runId: string }) => ScopedCommandContext | null;
// search_tools owns discovery now. Historical rationale for the retired local search_commands schema:
/* Lenient on purpose: an empty or extra-keyed search still lists commands instead of failing. */
const identifier = z.string().trim().min(1).max(100)
  .describe('A command ID from search_tools, such as "task.list" or "note.create".');
const target = z.strictObject({ command: identifier });
const canonicalOperation = target.extend({ input: z.record(z.string(), z.unknown()).default({})
  .describe('The command’s arguments as an object. Use {} when it takes none.') });
const flatFirstCall = z.looseObject({ command: identifier, input: z.never().optional() })
  .refine(({ command }) => supportsFirstCall(command))
  .transform(({ command, input: _input, ...args }) => ({ command, input: args }));
export const operation = z.union([canonicalOperation, flatFirstCall]);
const empty = z.object({});
const aliases = new Map(Object.entries(legacyAliases));
export const resolveCommandId = (id: string) => aliases.get(id) ?? id;

function surfaceTool<S extends z.ZodType>(id: ToolId, description: string, input: S, run: (
  data: z.output<S>, context: ToolExecutionContext, options?: ToolExecutionOptions,
) => unknown, invalidEnvelope?: (context: ToolExecutionContext, error: z.ZodError) => unknown): ToolRegistration {
  return {
    descriptor: { id, description, inputSchema: z.toJSONSchema(Object.is(input, operation) ? canonicalOperation : input, { io: 'input' }), readOnly: false },
    policy: { authorize: ({ principal }) => principal.id === 'desktop-operator' ? 'allow' : 'deny' },
    handler: async (context, options) => {
      const parsed = input.safeParse(context.input ?? {});
      if (!parsed.success) {
        const recovery = invalidEnvelope?.(context, parsed.error);
        if (recovery) return recovery;
        throw new ToolInputError({ message: argumentError(id, parsed.error) });
      }
      try { return await run(parsed.data, context, options); }
      catch (error) {
        if (error instanceof CommandApprovalError) return { status: error.status, message: error.message, started: false };
        if (error instanceof ToolInputError || priorFailure(error)) throw error;
        throw new ToolInputError({ message: commandError(error) });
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

// run_command returns the schema inline for repair. describe_tool is the current standalone lookup.
// Historical rationale for the retired recovery hint:
/* A command failed; a command-input error points at describe_command so the next call can be right. */
// Remove after Jini 0.7.10: keep full, model-readable recovery with the failed call.
function invalidInput(info: CommandInfo, error: z.ZodError) {
  const corrections = fieldCorrections(error);
  return { status: 'invalid', started: false, inputSchema: info.inputSchema,
    example: { command: info.id, input: info.example },
    corrections, message: corrections.join('. ') };
}

async function withInputErrors(info: CommandInfo, issues: () => z.ZodError | undefined, run: () => unknown) {
  try { return await run(); }
  catch (error) {
    if ((error instanceof CommandRefusal && error.code === 'INPUT') || priorFailure(error)?.error.code === 'DIFM_INPUT') {
      const invalid = issues();
      if (invalid) return invalidInput(info, invalid);
    }
    throw error;
  }
}

function session({ scopeOf, registry, context, options, guidance, allowCommand }: {
  scopeOf: Scope; registry: DesktopRegistry;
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
    invoke: ({ command, input }: z.infer<typeof operation>) => {
      const id = resolveCommandId(command);
      const info = registry.describe(id);
      if (!info) {
        const missing = missingLocalCalendar(id);
        if (missing) return missing;
        throw new Error(unknownCommand(command));
      }
      if (!permitted(id)) throw new Error(unavailableCommand(id));
      scope?.phone?.check();
      scope?.reportCommand?.(id);
      const normalized = normalizeCommandInput(id, input, command);
      return withInputErrors(info, () => registry.inputIssues(id, normalized),
        () => guided(registry.invoke(id, normalized, caller), id, info.guidanceCapabilities));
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

export function commandKeywords(registry: DesktopRegistry, installedKeywords: () => Record<string, string>[], keywords?: Record<string, string>) {
  return mergeKeywordMaps({ maps: [
    { ...legacyKeywords, ...desktopKeywords, ...keywords },
    ...installedKeywords().map((declaration) => Object.fromEntries(Object.entries(declaration).flatMap(([raw, words]) => {
      const id = resolveCommandId(raw);
      return registry.describe(id) ? [[id, words]] : [];
    }))),
  ] });
}

const jsonExample = z.record(z.string(), z.json());

export function commandCatalogEntries(registry: DesktopRegistry, scope: ScopedCommandContext | null, allowCommand?: (id: string) => boolean) {
  const permitted = (id: string) => {
    const info = registry.describe(id);
    return Boolean(info && commandAvailable(scope, info, allowCommand));
  };
  return registry.list().flatMap<(Pick<CommandInfo, 'id' | 'description'> & Partial<Omit<CommandInfo, 'inputExample'>> & { readOnly: boolean; inputExample?: z.output<typeof jsonExample> })>((info) => {
    const { id, description, inputSchema, outputSchema, risk, undoable, inputExample } = info;
    if (permitted(id)) return [{ id, description, inputSchema, outputSchema, inputExample: jsonExample.safeParse(inputExample).data,
      readOnly: risk === 'read', risk, undoable, get example() { return info.example; } }];
    const human = allowCommand?.(id) !== false && humanStepFor(info, scope, permitted);
    return human ? [{ ...human, description, readOnly: true }] : [];
  });
}

export function buildCommandTools({ registry, scopeOf, guidance, allowCommand }: {
  registry: DesktopRegistry; scopeOf: Scope; guidance?: CommandGuidance; allowCommand?: (id: string) => boolean;
}) {
  const access = (context: ToolExecutionContext, options?: ToolExecutionOptions) => session({ registry, scopeOf, context, options, guidance, allowCommand });
  return [
    // Remove after Jini 0.7.10 provides a host-bound run_command with input recovery.
    surfaceTool('run_command', 'Run a DIFM command by ID with its arguments in input. Use search_tools for signatures or describe_tool for the full schema. External writes and destructive actions require approval.', operation,
      (data, context, options) => access(context, options).invoke(data), (context, error) => {
        const id = z.object({ command: identifier }).safeParse(context.input).data?.command;
        const info = id && registry.describe(resolveCommandId(id));
        return info && commandAvailable(scopeOf({ runId: context.run.id }), info, allowCommand) ? invalidInput(info, error) : undefined;
      }),
    surfaceTool('undo', 'Undo reversible changes from the latest mutating turn in this chat. Preview with run_command using undo.target. Report any skipped, stale or unavailable changes.', empty, (_, context) => access(context).undo()),
  ];
}
