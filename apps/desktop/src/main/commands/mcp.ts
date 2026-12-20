import { CommandApprovalError, CommandRefusal as RegistryRefusal, type CommandInfo } from '@difm/commands';
import { type ToolExecutionContext, type ToolDescriptor, type ToolMetadata, type ToolExecutionOptions, type ToolRegistration } from '@jini-ai/core';
import { mergeKeywordMaps } from '@jini-ai/registry/tool-catalog-builder';
import { z } from 'zod';
import { selectedSkillName } from '../composition/bridges/extensions-adapters.ts';
import { legacyAliases, legacyKeywords, normalizeCommandInput } from './aliases.ts';
import type { CommandCaller, DesktopRegistry } from './service.ts';
import { CommandRefusal, META_TOOLS, type McpToolDef } from '@jini-ai/mcp';
import { createCommandSurface } from '@jini-ai/mcp/zod';
import { priorFailure, refusalMessage } from '../composition/diagnostics/dispatcher.ts';
import { randomUUID } from 'node:crypto';
import { rankingVocabulary } from './catalog.ts';
import { commandUsage } from './command-usage.ts';
import { authoredCommandExamples } from './command-examples.ts';

import { commandToolIds, usesDifmTabTools, type ScopedCommandContext } from '@difm/contracts';
export { commandToolIds };
type Scope = (input: { runId: string }) => ScopedCommandContext | null;
const aliases = new Map(Object.entries(legacyAliases));
export const resolveCommandId = (id: string) => aliases.get(id) ?? id;

const taskTurnCommands = new Set([
  'taskRun.progress', 'taskRun.skill', 'taskRun.references', 'taskRun.draft', 'taskRun.complete', 'integration.call', 'integration.listTools',
]);
const phoneCommands = new Set(['web.fetch', 'integration.listTools', 'integration.call', 'phone.saveAttachment']);

const pluginReads = new Set(['plugin.search', 'plugin.describe', 'plugin.readFile', 'plugin.readNotes', 'plugin.load', 'plugin.searchLocal', 'skill.read']);
const backgroundReads = new Set([...pluginReads, 'library.search', 'library.get']);
const scheduledScheduleCommands = new Set(['schedule.history', 'schedule.openRun']);
const notificationInboxCommands = new Set(['notification.inbox', 'notification.open', 'notification.read', 'notification.retry', 'notification.setOpen']);
const historyCommands = new Set(['activity.list', 'undo.target', 'undo.apply']);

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

function backgroundAllowed(scope: ScopedCommandContext, id: string, info: CommandInfo) {
  if (scope.toolProfile !== 'full') return false;
  if (scope.scheduled && id.startsWith('schedule.') && !scheduledScheduleCommands.has(id)) return false;
  if (scope.scheduled && id === 'task.list') return info.risk === 'read';
  return info.background === true || backgroundReads.has(id);
}

// Task, phone and background runs each have a closed allowlist.
function restrictedRun(scope: ScopedCommandContext, id: string, info: CommandInfo) {
  if (historyCommands.has(id)) return isInteractiveChat(scope);
  if (scope.task) return taskTurnCommands.has(id);
  if (scope.phone) return phoneAllowed(id, info);
  return isBackground(scope) ? backgroundAllowed(scope, id, info) : undefined;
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

function turnCanUseCommands(scope: ScopedCommandContext | null): scope is ScopedCommandContext {
  return !!scope && !scope.skillLearning && !scope.ocrVision;
}

function foregroundCommand(scope: ScopedCommandContext, id: string) {
  const browser = browserCommand(scope, id);
  if (browser !== undefined) return browser;
  if (restrictedToOtherRuns(id)) return false;
  if (scope.toolProfile === 'skills') return id === 'skill.read' || id === 'plugin.readFile';
  if (scope.toolProfile === 'memory') return /^(memory|library|pdf|sheet|web|weather)\./u.test(id);
  return scope.toolProfile === 'full' && desktopContextAvailable(scope, id);
}

function backgroundTabCommand(scope: ScopedCommandContext, id: string) {
  if (!(scope.task || scope.scheduled) || !scope.browserAccess || !id.startsWith('tab.')) return undefined;
  return !scope.channelMessage && !scope.phone && scope.browserAccess !== 'none' && scope.browserControl === 'playwright';
}

function allowed(scope: ScopedCommandContext | null, id: string, info: CommandInfo) {
  if (!turnCanUseCommands(scope) || info.uiOnly) return false;
  return backgroundTabCommand(scope, id) ?? restrictedRun(scope, id, info) ?? foregroundCommand(scope, id);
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

function session({ scopeOf, registry, context, options, guidance, allowCommand }: {
  scopeOf: Scope; registry: DesktopRegistry; context: ToolExecutionContext; options?: ToolExecutionOptions;
  guidance?: CommandGuidance; allowCommand?: (id: string) => boolean;
}) {
  const scope = scopeOf({ runId: context.run.id });
  const permitted = (id: string) => {
    const info = registry.describe(id);
    return Boolean(info && commandAvailable(scopeOf({ runId: context.run.id }), info, allowCommand));
  };
  const caller: CommandCaller = {
    actor: 'agent', origin: 'ai-run', scope: scope?.libraryChatId ?? context.run.id, turn: context.run.id,
    signal: context.signal, skill: selectedSkillName(scope?.memoryQuery ?? ''), chatScope: scope ?? undefined,
    timeZone: scope?.workspace?.timeZone, tool: { context, options },
    historyAccess: isInteractiveChat(scope) ? permitted : undefined,
  };
  return async (id: string, input: Record<string, unknown>) => {
    const info = registry.describe(id);
    if (!info || !permitted(id)) throw new RegistryRefusal('UNAVAILABLE');
    scope?.phone?.check();
    scope?.reportCommand?.(id);
    const output = registry.invoke(id, normalizeCommandInput(id, input), caller);
    const capabilities = info.guidanceCapabilities;
    return guidance && capabilities?.length
      ? withGuidance(output, () => guidance({ runId: context.run.id, command: id, capabilities, signal: context.signal }))
      : output;
  };
}

const desktopKeywords = { get_page_context: 'current workspace route tab visible selection selected slide PDF page task note Library filters sidebar navigation folder tree width', 'task.update': 'update task set status', 'note.update': 'edit save replace note',
  'calendar.create': 'add this to my calendar put on calendar schedule a call book appointment dentist lunch meeting event tomorrow Friday next Monday agenda',
  'activity.list': 'activity audit history what did you change recent changes today last hour tool attempts',
  'undo.target': 'undo that last change can revert roll back previous turn inverse preview',
  'settings.set': 'switch application interface language English Spanish locale theme dark light sidebar collapse expand pin unpin icon rail navigation folder tree resize width wider narrower tab wrapping chat history switch app light theme dark mode system appearance',
  'navigation.open': 'open go to show switch navigate workspace destination page screen section Tasks Notes Files Calendar Settings Learning Scheduled Jobs stickies board sticky notes',
  'task.open': 'open show view task detail All Tasks list board Needs you inbox waiting task type page filter status',
  'stickies.create': 'add new quick sticky note jot down remember post-it yellow memo board',
  'stickies.to_todo': 'turn convert sticky note into to-do task make actionable move off board',
  'note.append': 'append add text paragraph line to end of existing note log journal meeting notes',
  'files.folder.move': 'move folder into another folder nest put folder inside parent subfolder reorganize folder tree top level',
  'files.move': 'move file document item out of one folder into another folder relocate',
  'files.item.add': 'add file item reference to folder also keep in other folders tag file',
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
  'visualization.change': 'edit rename delete remove restore duplicate pin saved chart graph playground name description notes',
  'visualization.search': 'find search look up saved chart graph playground name description notes',
  'visualization.saveCard': 'save keep bookmark name describe canvas chart graph playground notes',
  'visualization.open': 'open show put saved chart graph back on playground canvas board',
  'view.samples.list': 'list view samples examples templates ready-made Views Samples tab',
  'view.samples.load': 'use load copy view sample example template into Views New tab draft',
  'playground.canvas.list': 'list read charts cards on playground canvas board positions layout grid',
  'playground.canvas.add': 'add put create new chart graph card on playground canvas board',
  'playground.canvas.move': 'move drag resize arrange snap chart card playground canvas board grid position',
  'playground.canvas.remove': 'remove delete trash clear chart card off playground canvas board',
  'playground.canvas.restore': 'undo restore bring back removed chart card playground canvas board',
  'schedule.openRun': 'open exact schedule result run history cursor detail',
  'trash.list': 'trash recycle bin recently deleted yesterday find lost file',
  'trash.restore': 'undelete recover restore bring back deleted doc note task chat',
  'trash.purge': 'permanently delete selected trash item', 'trash.empty': 'empty clear all trash bin',
  'plugin.list': 'list all every installed enabled disabled available plugins inventory which plugins status',
  'pdf.list': 'list find search my PDFs PDF documents files pages needs signature signing status Office',
  'pdf.open': 'open show view PDF document viewer page sign review',
  'pdf.rename': 'rename PDF file name title',
  'pdf.import': 'import add upload PDF from path folder chat attachment',
  'pdf.detect_sign_fields': 'detect find signature sign here fields PDF locate mark positions',
  'pdf.add_field': 'add place signature initials date text field PDF signing page last page',
  'pdf.add_fields': 'add place several recurring signature initials date fields on every page',
  'pdf.find_text': 'PDF layout bounds position coordinates find text OCR scanned underscore blank signature rule line anchors',
  'pdf.page_image': 'look see view picture image screenshot PDF page scan read visually',
  'pdf.rotate_pages': 'rotate turn PDF pages sideways upside down clockwise',
  'pdf.reorder_pages': 'reorder move rearrange sort PDF pages order front back swap',
  'pdf.signing_state': 'read review signing draft fields PDF IDs revision signer names completion AcroForm widgets',
  'pdf.view_state': 'read visible PDF page zoom Find bottom sheet tab height expansion',
  'pdf.set_view': 'scroll go to PDF page next previous zoom find expand collapse resize bottom sheet fields signers sign details labels actions highlight form field',
  'pdf.set_signer': 'set signer name choose assigned signer for PDF signing',
  'pdf.update_field': 'move resize edit assign change signer or required signing field',
  'pdf.remove_field': 'remove delete empty PDF signing field',
  'pdf.start_signing': 'start open prepare signer guided signing PDF',
  'pdf.new_signing_draft': 'start new fresh reset draft sign again already signed PDF keep original signed copy',
  'pdf.finish_signing': 'finish finalize save signed PDF certificate approval',
  'pdf.fill_fields': 'fill type write address date name email checkbox signing draft PDF values',
  'pdf.fill_and_sign': 'fill and sign PDF agreement contract address date saved signature certificate one approval',
  'pdf.apply_saved_signature': 'apply all saved signatures initials owner marks to signing fields',
  'pdf.ask_field_value': 'ask choice card unknown signing field answer',
  'pdf.create_signature': 'create type draw adopt reusable signature initials once',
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

const jsonRecord = z.record(z.string(), z.json());
const record = z.record(z.string(), z.unknown());
export const commandDispatchId = 'difm_command_dispatch';
const commitInput = z.strictObject({ token: z.uuid(), toolId: z.string(), input: record });
type CommandBinding = { runId: string; commit: (input: z.input<typeof commitInput>, signal?: AbortSignal) => Promise<unknown>; forward?: (input: { toolId: string; input: unknown; readOnly: boolean }, signal?: AbortSignal) => Promise<unknown> };
export type SurfaceContext = CommandBinding & { scope: ScopedCommandContext | null; raw?: unknown; inspect?: boolean };

function usageFor(info: CommandInfo) {
  // Human steps already carry the instructions for handing control back to the user.
  const notes = info.usageNotes ?? info.humanStep?.hint ?? commandUsage[info.id];
  // Approval applies independently of which source supplied the tool instructions.
  return info.agentNeedsPerson ? [notes, 'A person must approve this tool call before it can run.'].filter(Boolean).join('\n') : notes;
}

export function commandCatalogEntries(registry: DesktopRegistry, keywords: Record<string, string> = {}) {
  return registry.allInfos().flatMap((info) => {
    if (info.uiOnly && !info.humanStep) return [];
    const example = info.uiOnly ? {} : jsonRecord.safeParse(info.inputExample ?? authoredCommandExamples[info.id]).data;
    return [{
      ...info, input: info.uiOnly ? z.strictObject({}) : info.surfaceInput ?? info.inputSchema,
      example, usageNotes: usageFor(info),
      keywords: keywords[info.id]?.split(/\s+/u), readOnly: info.risk === 'read',
    }];
  });
}

function describeHumanStep(info: CommandInfo) {
  const hint = info.humanStep;
  if (hint) throw new CommandRefusal({ code: 'human_action_required',
    message: hint.hint + (hint.assistedBy ? ` The assisting command is ${hint.assistedBy}.` : '') });
}

function admission(context: SurfaceContext, info: CommandInfo, allowCommand?: (id: string) => boolean) {
  const { scope } = context;
  if (info.uiOnly && info.humanStep) {
    return allowCommand?.(info.id) !== false && scope?.toolProfile === 'full' && restrictedRun(scope, info.id, info) === undefined;
  }
  return commandAvailable(scope, info, allowCommand);
}

type DispatchReply = { ok: true; output?: unknown } | { ok: false; code: string; message: string };
function dispatchRefusal(error: unknown): DispatchReply {
  const failure = priorFailure(error);
  if (failure?.kind === 'refusal') return { ok: false, code: failure.error.code, message: refusalMessage(failure.error) };
  const code = error instanceof CommandApprovalError ? error.status : error instanceof RegistryRefusal ? error.code : 'command_failed';
  return { ok: false, code, message: error instanceof Error ? error.message : 'The command failed.' };
}
function makeDispatchBridge({ registry, scopeOf, guidance, allowCommand }: {
  registry: DesktopRegistry; scopeOf: Scope; guidance?: CommandGuidance; allowCommand?: (id: string) => boolean;
}) {
  const pending = new Map<string, { runId: string; id: string }>();
  const tool: ToolRegistration = {
    descriptor: { id: commandDispatchId, description: 'Execute one authenticated internal desktop command continuation for an issued dispatch ticket.\nUse when: Called internally by the MCP gateway bridge to commit a previously authorized command surface call with its single-use token.\nDon\'t use when: Discovering or invoking user-facing desktop commands directly — use the command surface search, describe, and execute meta-tools instead.\nArguments: token (required single-use UUID ticket issued by the dispatch bridge for the active run), toolId (required registered command ID matching the ticket), input (required argument record forwarded to the target command).\nReturns: DispatchReply object { ok: true, output? } on success, or { ok: false, code, message } on refusal or failure.\nSide effects: Consumes the single-use pending ticket and invokes the underlying desktop registry command (side effects depend on toolId).\nFails when: Returns { ok: false, code: "unavailable" } if the ticket is missing, already consumed, or belongs to a different runId/toolId; returns { ok: false, code } with RegistryRefusal codes (such as UNAVAILABLE, INPUT, BUSY, CHANGED), CommandApprovalError status ("declined" or "cancelled"), prior refusal codes, or "command_failed"; denied by policy if principal.id is not "desktop-operator".\nKeywords: internal command dispatch, gateway continuation, execute desktop ticket. Examples: "Commit a pending command surface call"; "Dispatch an authenticated desktop command token".',
      inputSchema: z.toJSONSchema(commitInput), metadata: { mcpGatewayOnly: true } as ToolMetadata },
    policy: { authorize: ({ principal }) => principal.id === 'desktop-operator' ? 'allow' : 'deny' },
    handler: async (context, options): Promise<DispatchReply> => {
      const { token, toolId, input } = commitInput.parse(context.input);
      const ticket = pending.get(token);
      if (ticket?.runId !== context.run.id || ticket.id !== toolId) return { ok: false, code: 'unavailable', message: 'Command unavailable.' };
      pending.delete(token);
      try {
        return { ok: true, output: await session({ registry, scopeOf, context, options, guidance, allowCommand })(toolId, input) };
      } catch (error) { return dispatchRefusal(error); }
    },
  };
  const dispatch = async ({ context, toolId, input, signal }: {
    context: SurfaceContext; toolId: string; input: unknown; signal?: AbortSignal;
  }) => {
    const token = randomUUID();
    pending.set(token, { runId: context.runId, id: toolId });
    const original = z.object({ input: record }).safeParse(context.raw).data?.input;
    try {
      const reply = await context.commit({ token, toolId, input: original ?? record.parse(input) }, signal) as DispatchReply;
      if (!reply.ok) throw new CommandRefusal({ code: reply.code, message: reply.message });
      // A void command still needs a JSON value for the MCP text block.
      return reply.output ?? null;
    } finally { pending.delete(token); }
  };
  return { tool, dispatch };
}

function federatedCommandEntries(descriptors: readonly ToolDescriptor[]) {
  return descriptors.flatMap(({ id, description, inputSchema, inputExample, usageNotes, readOnly, metadata }) =>
    metadata?.callerScope === 'host-only' ? [] : [{
      id, description: description ?? id, input: inputSchema ?? { type: 'object', additionalProperties: false },
      example: inputExample ?? jsonRecord.safeParse(authoredCommandExamples[id]).data,
      usageNotes: usageNotes ?? commandUsage[id], readOnly: readOnly === true,
    }]);
}

async function inspectCommands(registry: DesktopRegistry, call: ReturnType<typeof createCommandSurface<SurfaceContext>>['call']) {
    const context: SurfaceContext = { runId: 'conformance', scope: null, inspect: true,
      commit: async () => { throw new Error('Conformance must not dispatch.'); } };
    const commands = commandCatalogEntries(registry);
    const uiOnly = new Set(commands.filter((info) => info.uiOnly).map(({ id }) => id));
    const descriptions = await Promise.all(commands.map(async ({ id }) => {
      const result = await call({ name: META_TOOLS.describe, input: { id } }, { context });
      const block = result.content.find((part) => part.type === 'text');
      return (result.structuredContent ?? JSON.parse(block?.text ?? '{}')) as {
        id?: string; unavailableReason?: string; inputExample?: unknown;
      };
    }));
    return { registered: registry.allInfos().length, exposed: commands.length, authored: commands.filter(({ example }) => example !== undefined).length,
      nonEmptyExamples: commands.filter(({ example }) => example && Object.keys(example).length > 0).length,
      // Inline examples bypass the example table, so check the assembled catalog as well.
      invalidUsageNotes: commands.flatMap(({ id, example, usageNotes }) => {
        if (usageNotes === undefined && example === undefined) return [];
        const note = usageNotes?.trim();
        return !note || note.startsWith('Illustrative only') ? [id] : [];
      }),
      quarantined: descriptions.flatMap((entry, index) => entry.unavailableReason || !entry.id ? [commands[index]!.id] : []),
      invalid: descriptions.flatMap((entry) => entry.id && entry.inputExample !== undefined && !uiOnly.has(entry.id) &&
        registry.inputIssues(entry.id, entry.inputExample) ? [entry.id] : []) };
}

function liveCommands(registry: DesktopRegistry, keywords: () => Record<string, string>) {
  const plugins = new Map<string, readonly ToolDescriptor[]>();
  let pluginRevision = 0;
  const pluginList = () => {
    const local = new Set(registry.allInfos().map(({ id }) => id));
    return [...new Map([...plugins.values()].flat().filter(({ id }) => !local.has(id)).map((descriptor) => [descriptor.id, descriptor])).values()];
  };
  let vocabulary = keywords();
  let vocabularyKey = JSON.stringify(vocabulary);
  let vocabularyRevision = 0;
  const refresh = () => {
    const next = keywords();
    const key = JSON.stringify(next);
    if (key !== vocabularyKey) { vocabulary = next; vocabularyKey = key; vocabularyRevision++; }
  };
  const revision = () => `${registry.revision()}:${pluginRevision}:${vocabularyRevision}`;
  const list = () => [...commandCatalogEntries(registry, rankingVocabulary(vocabulary)),
    ...federatedCommandEntries(pluginList())];
  const listRanked = () => [...registry.allInfos().map(({ id, description, inputSchema }) => ({ id, description, inputSchema })), ...pluginList()];
  function federatedFor(id: string, runId: string) {
    const own = plugins.get(runId)?.find((descriptor) => descriptor.id === id);
    const indexed = pluginList().find((descriptor) => descriptor.id === id);
    return !!own && !!indexed && JSON.stringify(own.inputSchema) === JSON.stringify(indexed.inputSchema) && own.readOnly === indexed.readOnly;
  }
  function publishPlugins(runId: string, descriptors: readonly ToolDescriptor[]) {
    plugins.set(runId, descriptors);
    pluginRevision++;
    return () => { if (plugins.delete(runId)) pluginRevision++; };
  }
  return { revision, list, listRanked, refresh, federatedFor, publishPlugins, vocabulary: () => vocabulary };
}

async function inspectRanking(call: ReturnType<typeof createCommandSurface<SurfaceContext>>['call'],
  context: SurfaceContext, rankedIds: readonly string[], surfaceIds: readonly string[], admit: (id: string) => boolean) {
  const admitted = await Promise.all(surfaceIds.map(async (id) => {
    const result = await call({ name: META_TOOLS.describe, input: { id } }, { context });
    return result.isError ? [] : [id];
  }));
  return { sqlite: rankedIds.filter(admit).sort(), admitted: admitted.flat().sort() };
}

export function bindCommandSurface({ registry, scopeOf, guidance, allowCommand, keywords, catalog, observe }: {
  registry: DesktopRegistry; scopeOf: Scope; guidance?: CommandGuidance; allowCommand?: (id: string) => boolean;
  keywords: () => Record<string, string>;
  catalog?: (source: () => readonly ToolDescriptor[], revision: () => string, vocabulary: () => Record<string, string>) => ReturnType<typeof import('./catalog.ts').rankDesktopCommands>;
  observe?: (event: { name: string; runId: string }) => void;
}) {
  const bridge = makeDispatchBridge({ registry, scopeOf, guidance, allowCommand });
  const live = liveCommands(registry, keywords);
  const ranker = catalog?.(live.listRanked, live.revision, live.vocabulary);
  const admit = (context: SurfaceContext, id: string) => {
    const info = registry.describe(id);
    return info ? admission(context, info, allowCommand) : live.federatedFor(id, context.runId);
  };
  const surface = createCommandSurface<SurfaceContext, ReturnType<typeof live.list>[number]>({
    commands: live,
    ...(ranker && { catalog: ranker }),
    admit: ({ toolId, context }) => context.inspect === true || admit(context, toolId),
    dispatch: (call) => {
      const info = registry.describe(call.toolId);
      if (info) {
        describeHumanStep(info);
        return bridge.dispatch(call);
      }
      if (!call.context.forward) throw new CommandRefusal({ code: 'unavailable', message: 'Command unavailable.' });
      return call.context.forward({ toolId: call.toolId, input: call.input, readOnly: call.requireReadOnly === true }, call.signal);
    },
    observe: ({ call }) => observe?.({ name: call.name, runId: call.context.runId }),
  });
  const contextOf = (binding: CommandBinding, raw?: unknown): SurfaceContext => ({ ...binding, scope: scopeOf(binding), raw });
  return {
    surface, refresh: live.refresh, inspect: () => inspectCommands(registry, surface.call), bridge: bridge.tool,
    inspectRanking: (runId: string, scope: ScopedCommandContext | null) => {
      const context = { runId, scope, commit: async () => { throw new Error('Ranking inspection must not dispatch.'); } };
      return ranker && inspectRanking(surface.call, context, ranker.ids(), live.list().map(({ id }) => id), (id) => admit(context, id));
    },
    publishPlugins: live.publishPlugins,
    mcp: (binding: CommandBinding): McpToolDef[] => surface.toolsFor({ context: contextOf(binding) }).map((tool, index) => ({
      ...tool,
      handler: (request) => surface.toolsFor({ context: contextOf(binding, request.args) })[index]!.handler(request),
    })),
    executeTool: (binding: CommandBinding, request: { name: string; input?: unknown; signal?: AbortSignal }) =>
      surface.executeTool(request, { context: contextOf(binding, request.input) }),
  };
}

export const isCommandMetaTool = (name: string) => Object.values(META_TOOLS).some((id) => id === name);

export function remoteCommandBinding({ runId, daemonUrl, bearer }: { runId: string; daemonUrl: string; bearer: string }): CommandBinding {
  const remote = async (toolId: string, input: unknown, signal?: AbortSignal, requireReadOnly = false) => {
    const response = await fetch(`${daemonUrl}/api/delegated-tool-calls`, {
      method: 'POST', redirect: 'error', signal,
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${bearer}` },
      body: JSON.stringify({ runId, toolUseId: randomUUID(), toolId, input, requireReadOnly }),
    });
    const body = await response.json() as { result?: { status: string; output?: unknown }; error?: { message?: string } };
    if (!response.ok || body.result?.status !== 'completed') {
      throw new CommandRefusal({ code: 'command_failed', message: body.error?.message ?? 'The command could not finish.' });
    }
    return body.result.output;
  };
  return { runId, commit: (input, signal) => remote(commandDispatchId, input, signal),
    forward: ({ toolId, input, readOnly }, signal) => remote(toolId, input, signal, readOnly) };
}

type StdioCall = ReturnType<typeof bindCommandSurface>['executeTool'];
type StdioRequest = Parameters<StdioCall>[1];
type StdioReply = Awaited<ReturnType<StdioCall>>;
type CallStdio = (name: StdioRequest['name'], input: unknown) => Promise<StdioReply>;
const stdioInput = z.object({ runId: z.string(), toolId: z.string(), input: z.unknown(), requireReadOnly: z.boolean().optional() });

function jsonContent(result: StdioReply): unknown {
  const text = typeof result.content === 'string' ? result.content : result.content.find((part) => part.type === 'text')?.text;
  return JSON.parse(text ?? 'null') as unknown;
}

async function stdioRead({ url, call, registry }: { url: URL; call: CallStdio; registry: DesktopRegistry }) {
  if (url.pathname === '/api/tools/search') {
    const result = await call(META_TOOLS.search, { query: url.searchParams.get('q') || '', limit: Number(url.searchParams.get('limit') || 10) });
    return Response.json({ hits: result.isError ? [] : jsonContent(result) });
  }
  if (!url.pathname.startsWith('/api/tools/')) return;
  const id = decodeURIComponent(url.pathname.slice('/api/tools/'.length));
  if (!registry.describe(id)) return;
  const reply = await call(META_TOOLS.describe, { id });
  if (reply.isError) return Response.json({ error: { code: 'NOT_FOUND', message: 'Command unavailable.' } }, { status: 404 });
  return Response.json({ ...record.parse(jsonContent(reply)), metadata: { mcpGatewayOnly: true } });
}

function allowedStdioLength(request: Request) {
  const length = Number(request.headers.get('content-length'));
  return Number.isFinite(length) && length > 0 && length <= 1024 * 1024;
}

async function stdioWrite({ request, runId, call, registry }: { request: Request; runId: string; call: CallStdio; registry: DesktopRegistry }) {
  if (!allowedStdioLength(request)) return;
  const parsed = await request.clone().json().catch((error: unknown): unknown => {
    if (error instanceof SyntaxError) return null;
    throw error;
  });
  const body = stdioInput.safeParse(parsed).data;
  if (body?.runId !== runId || !registry.describe(body.toolId)) return;
  const reply = await call(body.requireReadOnly ? META_TOOLS.executeReadonly : META_TOOLS.execute, { toolId: body.toolId, input: body.input });
  const content = typeof reply.content === 'string' ? [{ type: 'text', text: reply.content }] : reply.content;
  return Response.json({ result: { status: 'completed', executionId: randomUUID(), output: { ...reply, content } } });
}

// Gemini's inherited stdio child speaks Jini's daemon routes. Translate only its transport envelope.
export function stdioCommandRoutes(binding: ReturnType<typeof bindCommandSurface>, registry: DesktopRegistry) {
  return (request: Request, runId: string) => {
    if (request.headers.has('origin') || request.headers.has('sec-fetch-site')) return;
    const url = new URL(request.url);
    const bearer = request.headers.get('authorization')?.match(/^Bearer (\S+)$/iu)?.[1];
    if (!bearer) return;
    const caller = remoteCommandBinding({ runId, daemonUrl: url.origin, bearer });
    const call = (name: string, input: unknown) => binding.executeTool(caller, { name, input, signal: request.signal });
    if (request.method === 'GET') return stdioRead({ url, call, registry });
    if (request.method === 'POST' && url.pathname === '/api/delegated-tool-calls') return stdioWrite({ request, runId, call, registry });
  };
}

// Historical rationale retained from the retired DIFM envelope and discovery adapters.

/** Catalog guidance entries are schema-bearing but are not Jini registry execution targets. */

// The retired search_commands schema was intentionally lenient before Jini took over discovery.

/* Lenient on purpose: an empty or extra-keyed search still lists commands instead of failing. */

// The retired run_command returned its schema inline so the model could repair a call immediately.

/* A command-input failure used to point at describe_command so the next call could succeed. */

// DIFM kept model-readable recovery inline until a host-bound Jini gateway owned it.

/**
 * Errors the model can act on. Each names what was wrong and what to send instead, because the
 * model reads only this text when it repairs a call.
 */

// Use structured keys, never the rejected argument values. "Unrecognized key: ..."
// looks like a labeled credential to the output scrubber.

/** The surface tool's own arguments did not parse. */

// Jini 0.7.8 always emits a generic gateway instruction, even for
// catalog-only guidance. Only rewrite descriptions explicitly owned by DIFM.
