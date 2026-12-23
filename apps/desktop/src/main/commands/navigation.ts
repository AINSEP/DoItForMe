import { createNavigationTools, NAVIGATION_CAPABILITIES, resolvePageNavigation, type NavigationTarget } from '@jini-ai/agentic/core';
import type { AgentNavigationScreen, PageEntityLookup } from '@jini-ai/core/contracts/site/agentic';
import { ToolInputError } from '@jini-ai/core';
import { z } from 'zod';
import { assistantMove } from '@difm/contracts/renderer-command';
import type { ChatFailureReporter, DifmPanel } from '@difm/contracts';
import { readWorkspaceContext, sectionsFor } from '../../contracts/workspace-context.ts';
import { updateRunWorkspace } from '../desktop-agent-turn-policy.ts';
import { emptyInput, jsonOutput, command } from './actions.ts';
import { readLivePage, readNavigationContext } from './page-controls.ts';
import { chatMayMovePage, offScreenChatMessage } from '@difm/contracts';
import type { CommandCaller, DesktopCommands } from './service.ts';

const itemId = z.string().trim().min(1).max(512);
const typedItem = z.strictObject({ type: z.string().min(1).max(32), id: itemId });
const tabId = z.string().min(1).max(512);
const canonicalNavigationInput = z.strictObject({ page: z.string().trim().min(1).max(200).describe('Exact page ID from navigation.list.'), item: itemId.optional(), tab: tabId.optional(), row: z.uuid().optional().describe('Record ID to show inside a saved view’s Collection.') });
// Record and date query keys are produced only by the authorized lookup, never taken from model input.
export const navigationInput = canonicalNavigationInput.extend({
  page: canonicalNavigationInput.shape.page.optional(), item: z.union([itemId, typedItem]).optional(),
  entity: typedItem.optional(), query: z.strictObject({ tab: tabId.optional() }).optional(),
}).refine(({ page, item, entity }) => Boolean(page || item || entity), 'Provide a page or an item.')
  .refine(({ item, entity, tab, query }) => !(item && entity) && !(tab && query?.tab), 'Do not combine alternate fields.');
const [listCapability, openCapability, contextCapability] = NAVIGATION_CAPABILITIES;

type Target = { type: string; routeTemplate: string; queryKey?: string };
type Screen = Omit<AgentNavigationScreen, 'entityTargets'> & { section: string; entityTargets: readonly Target[] };
function targetFor(page: string): Target | undefined {
  if (page === 'tasks' || page.startsWith('tasks-')) return { type: 'task', routeTemplate: '/' + page, queryKey: 'task' };
  switch (page) {
    case 'calendar': return { type: 'calendar-event', routeTemplate: '/calendar', queryKey: 'event' };
    case 'slides': return { type: 'deck', routeTemplate: '/slides/:id' };
    case 'office-docs': return { type: 'doc', routeTemplate: '/office-docs', queryKey: 'id' };
    case 'office-sheets': return { type: 'sheet', routeTemplate: '/office-sheets', queryKey: 'id' };
    case 'folders': return { type: 'file', routeTemplate: '/folders', queryKey: 'item' };
    case 'views': return { type: 'view', routeTemplate: '/views', queryKey: 'view' };
    default: return;
  }
}

function screenQueries(id: string, queryKey?: string): AgentNavigationScreen['allowedQueryParams'] {
  const tab = id === 'folders' ? ['viewer', 'add'] : sectionsFor(readWorkspaceContext('#/' + id)?.page ?? 'chat');
  return { ...(tab.length ? { tab } : {}), ...(id === 'calendar' ? { date: null } : {}),
    ...(id === 'folders' ? { folder: null } : {}), ...(queryKey ? { [queryKey]: null } : {}) };
}

function screenTargets(id: string, target?: Target) {
  if (!target) return [];
  return id === 'office-docs' ? [{ ...target, type: 'note' }, target] : [target];
}

function screenFor({ id, path, description, nav, render }: DifmPanel): Screen {
  const target = targetFor(id);
  return { id, label: nav?.label ?? render.title, description: description ?? '', path: path ?? '/' + id,
    section: nav?.group ?? 'Workspace',
    routeTemplates: target ? [target.routeTemplate] : [], entityTargets: screenTargets(id, target),
    allowedQueryParams: screenQueries(id, target?.queryKey) };
}

type Ports = {
  commands: DesktopCommands;
  panels: () => readonly DifmPanel[];
  lookupEntity: (caller: CommandCaller) => PageEntityLookup;
  report?: ChatFailureReporter;
};

type OpenInput = z.output<typeof navigationInput>;

type Selection = 'confirmed' | 'unconfirmed' | 'unsupported';
const unobserved = 'Navigation was sent to the app, but the destination was not confirmed. Read page.context before retrying.';

async function dispatchPage({ commands, report }: Pick<Ports, 'commands' | 'report'>, caller: CommandCaller, path: string, entityId?: string): Promise<{ selection: Selection; warning?: string }> {
  caller.signal?.throwIfAborted();
  const { canonical, internal } = pageAddresses(commands, path);
  const scope = caller.chatScope;
  if (!scope?.openPage) {
    commands.navigate({ page: canonical.slice(1) });
    return { selection: 'unsupported' };
  }
  scope.openPage(canonical.slice(1));
  updateOpenedWorkspace(scope, internal, entityId);
  return scope.pageControl ? observeOpen(caller, canonical, entityId, report) : { selection: 'unsupported' };
}

function pageAddresses(commands: DesktopCommands, path: string) {
  const route = commands.routeAddresses?.()?.translate('#' + path);
  if (!route) return { canonical: path, internal: '#' + path };
  return { canonical: route.canonical.slice(1), internal: route.internal };
}

function updateOpenedWorkspace(scope: NonNullable<CommandCaller['chatScope']>, hash: string, entityId?: string) {
  const workspace = readWorkspaceContext(hash);
  updateRunWorkspace(scope, workspace?.page === 'slides' && entityId ? { ...workspace, recordId: entityId } : workspace);
}

function unconfirmedOpen(error: unknown, caller: CommandCaller, report?: ChatFailureReporter): { selection: Selection; warning: string } {
  if (error instanceof Error && error.message === offScreenChatMessage) return { selection: 'unconfirmed', warning: offScreenChatMessage };
  if (!(error instanceof ToolInputError) && !caller.signal?.aborted) report?.({ operation: 'navigation.observe', error });
  return { selection: 'unconfirmed', warning: unobserved };
}

async function observeOpen(caller: CommandCaller, path: string, entityId: string | undefined, report?: ChatFailureReporter): Promise<{ selection: Selection; warning?: string }> {
  try {
    const { snapshot, result } = await readLivePage({ capabilityId: 'page.context', input: { destination: path, ...(entityId && { entityId }) } }, caller);
    if (!snapshot) return { selection: 'unconfirmed', warning: unobserved };
    if (entityId === undefined || result === true) return { selection: 'confirmed' };
    return { selection: 'unconfirmed', warning: 'The page opened, but the item selection was not confirmed. Read page.context before retrying.' };
  } catch (error) {
    return unconfirmedOpen(error, caller, report);
  }
}

/** Back, forward and reload go straight to the window, so they ask first whether this chat is the one on screen. */
async function movePage<T>(caller: CommandCaller, move: () => T) {
  if (caller.actor === 'agent' && !await chatMayMovePage(caller.chatScope, caller.signal)) throw new ToolInputError({ message: offScreenChatMessage });
  return move();
}

async function resolveDestination(screen: Screen, entity: OpenInput['entity'], tab: string | undefined, lookupEntity: PageEntityLookup) {
  const query = tab === undefined ? undefined : { tab };
  if (!entity) return { ...await resolvePageNavigation({ screen, input: { query } }), entityId: undefined };
  const target = screen.entityTargets.find(({ type }) => type === entity.type);
  if (!target) return;
  const record = await lookupEntity({ page: screen.id, ...entity });
  if (!record) return;
  const resolved = target.queryKey && record.params.id
    ? { ...record, query: { ...record.query, [target.queryKey]: record.params.id } }
    : record;
  return { ...await resolvePageNavigation({ screen, input: { entity, query } }, { lookupEntity: async () => resolved }), entityId: record.entityId };
}

type DestinationDetails = { selection: Selection; warning?: string; label: string; href: string; entity?: OpenInput['entity']; nextAction?: NonNullable<Awaited<ReturnType<typeof resolveDestination>>>['nextAction'] };

async function findDestination(screen: Screen, entity: OpenInput['entity'], item: string | undefined, tab: string | undefined, lookup: PageEntityLookup) {
  const candidates = entity || item === undefined ? [entity] : screen.entityTargets.map(({ type }) => ({ type, id: item }));
  for (const selected of candidates) {
    const destination = await resolveDestination(screen, selected, tab, lookup);
    if (destination) return { selected, destination };
  }
}

/** Only a saved view holds Collection records; the page itself reports whether the record is there. */
function rowPath(path: string, selected: OpenInput['entity'], row: string | undefined) {
  if (row === undefined) return path;
  return selected?.type === 'view' ? `${path}${path.includes('?') ? '&' : '?'}row=${row}` : undefined;
}

function rowDiagnostic(): NavigationDiagnostic {
  return { field: 'row', example: JSON.stringify({ page: 'views', item: '<view id>', row: '<record id>' }) };
}

function selectionId(entity: OpenInput['entity']) {
  return entity?.type === 'calendar-event' ? entity.id.replace(/^(?:event|google):/u, '') : entity?.id;
}

type NavigationDiagnostic = { field: string; example?: string; validEntityTypes?: string[] };

function tabDiagnostic(page: string, firstTab?: string): NavigationDiagnostic {
  return { field: 'tab', example: firstTab ? JSON.stringify({ page, tab: firstTab }) : undefined };
}

function entityDiagnostic(screen: Screen, entity?: OpenInput['entity']): NavigationDiagnostic {
  const validEntityTypes = screen.entityTargets.map(({ type }) => type);
  const knownType = entity && validEntityTypes.includes(entity.type);
  const field = entity ? knownType ? 'entity.id' : 'entity.type' : 'item';
  const type = knownType ? entity.type : validEntityTypes[0];
  const example = type && JSON.stringify({ page: screen.id, entity: { type, id: `<${type} id>` } });
  return { field, example, validEntityTypes };
}

const needsYouLabels = new Set(['needs you', 'inbox', 'work inbox']);

function normalizedLabel(text: string) {
  return text.trim().toLowerCase().replace(/[\s_-]+/gu, ' ');
}

const itemPage = new Map([['deck', 'slides'], ['task', 'tasks'], ['doc', 'office-docs'], ['sheet', 'office-sheets'],
  ['file', 'folders'], ['note', 'office-docs'], ['view', 'views'], ['calendar-event', 'calendar']]);

function pageAlias(screens: Map<string, Screen>, page: string) {
  if (screens.has(page)) return page;
  const label = normalizedLabel(page);
  const aliases = [...screens.values()].filter((screen) => [screen.id, screen.label].some((text) => normalizedLabel(text) === label));
  return aliases.length === 1 ? aliases[0]?.id : undefined;
}

async function inferPage(screens: Map<string, Screen>, id: string, lookup: PageEntityLookup) {
  const matches: string[] = [];
  for (const [type, page] of itemPage) {
    if (type === 'note' || !screens.get(page)?.entityTargets.some((entry) => entry.type === type)) continue;
    if (await lookup({ page, id, type })) matches.push(page);
  }
  return matches.length === 1 ? matches[0] : undefined;
}

function missingDestination(screens: Map<string, Screen>) {
  return { ok: false, code: 'invalid_destination', validIds: [...screens.keys()],
    message: 'Send {page: string, item?: string, tab?: string}. Use a listed page or a uniquely identifiable saved item.',
    example: { page: 'memory' } };
}

function unpackNavigation(input: OpenInput) {
  return {
    entity: input.entity ?? (typeof input.item === 'object' ? input.item : undefined),
    item: typeof input.item === 'string' ? input.item : undefined,
    tab: input.tab ?? input.query?.tab,
  };
}

function unpackPageShorthand(input: OpenInput) {
  if (!input.page || input.item || input.entity) return input;
  const shorthand = /^slides\/([a-z0-9-]+)$/u.exec(input.page);
  return shorthand ? { ...input, page: 'slides', item: shorthand[1] } : input;
}

/** Stickies and Needs you are views of All Tasks, so they open through task.open. */
function taskViewFor(label: string, item: string | undefined) {
  if (label === 'stickies') return { panel: 'stickies' as const, stickyId: item };
  // The old Inbox page is now the Needs you tab on All Tasks (owner 2026-12-09).
  return needsYouLabels.has(label) ? { inbox: true } : undefined;
}

async function openNavigation(ports: Ports, caller: CommandCaller, raw: OpenInput) {
  const input = unpackPageShorthand(raw);
  const { entity, item, tab } = unpackNavigation(input);
  const bound = bindNavigation(ports, caller, entity, input.row);
  const screens = bound.catalog();
  const taskView = screens.has('tasks') ? taskViewFor(normalizedLabel(input.page ?? ''), item) : undefined;
  if (taskView) return ports.commands.registry.invoke('task.open', taskView, caller);
  const page = input.page ? pageAlias(screens, input.page) : await inferredDestination(screens, ports.lookupEntity(caller), entity, item);
  if (!page || !screens.has(page)) return missingDestination(screens);
  return bound.open({ page, item: item ?? entity?.id, tab });
}

function inferredDestination(screens: Map<string, Screen>, lookup: PageEntityLookup, entity?: OpenInput['entity'], item?: string) {
  if (entity) return itemPage.get(entity.type);
  return item === undefined ? undefined : inferPage(screens, item, lookup);
}

function bindNavigation(ports: Ports, caller: CommandCaller, entity?: OpenInput['entity'], row?: string) {
  let screens: Map<string, Screen> | undefined;
  const catalog = () => screens ??= new Map(ports.panels().map(screenFor).map((screen) => [screen.id, screen]));
  let details: DestinationDetails | undefined;
  let diagnostic: NavigationDiagnostic | undefined;
  const { execute } = createNavigationTools({ ports: {
    listPages: () => [...catalog().values()],
    readContext: () => readNavigationContext(caller),
    openPage: async ({ page, item, tab }) => {
      const screen = catalog().get(page)!; // Jini checks membership in this request's page list.
      const tabs = screen.allowedQueryParams.tab ?? [];
      if (tab !== undefined && !tabs.includes(tab)) {
        diagnostic = tabDiagnostic(page, tabs[0]);
        return { ok: false, code: 'invalid_tab', validIds: tabs };
      }
      const found = await findDestination(screen, entity, item, tab, ports.lookupEntity(caller));
      if (!found) {
        diagnostic = entityDiagnostic(screen, entity);
        return { ok: false, code: 'unknown_item', validIds: [] };
      }
      const { selected, destination: { nextAction, entityId } } = found;
      const path = rowPath(found.destination.path, selected, row);
      if (!path) {
        diagnostic = rowDiagnostic();
        return { ok: false, code: 'unknown_item', validIds: [] };
      }
      const observed = await dispatchPage(ports, caller, path, entityId ?? selectionId(selected));
      details = { label: screen.label, href: ports.commands.routeAddresses?.()?.translate('#' + path).canonical ?? '#' + path, entity: selected, nextAction, ...observed };
      return { ok: true, selection: observed.selection };
    },
  } });
  return { catalog, execute: (capabilityId: string) => execute({ capabilityId, input: {} }, { signal: caller.signal }),
    open: async ({ page, item, tab }: NavigationTarget) => {
      const result = await execute({ capabilityId: openCapability.id,
        input: { page, ...(item !== undefined && { item }), ...(tab !== undefined && { tab }) } });
      // Check cancellation before dispatch in dispatchPage, not after the route has changed.
      return details ? { ...result, ...details } : { ...missingDestination(catalog()), ...result, ...diagnostic };
    },
  };
}

export function registerNavigation(ports: Ports) {
  const { commands } = ports;
  const { registry } = commands;
  registry.register(command({ output: jsonOutput,
    id: 'navigation.list', description: listCapability.description + ' Also lists the page’s tabs and supported entity types.\nUse when: finding valid page IDs, tabs, or entity types before calling navigation.open.\nDon\'t use when: reading the current screen — use page.context instead; or navigating directly when you already know the destination — use navigation.open instead.\nArguments: None (empty object {}).\nReturns: Array of page entries containing id, label, description, path, section, routeTemplates, entityTargets, allowedQueryParams, entityTypes, and tabs.\nSide effects: None; read-only.\nFails when: Input validation fails (INPUT) or the command is unavailable (UNAVAILABLE).\nKeywords: list pages, workspace screens, navigation destinations.\nExamples: "What pages exist in the app?"; "Show me the tabs available on the Tasks page."', input: emptyInput, risk: 'read',
    apply: async (_, caller) => {
      const { execute, catalog } = bindNavigation(ports, caller);
      const result = await execute(listCapability.id);
      if (!Array.isArray(result)) return result;
      return result.map((page) => {
        const screen = catalog().get(page.id)!;
        return { ...page, entityTypes: screen.entityTargets.map(({ type }) => type), tabs: screen.allowedQueryParams.tab ?? [] };
      });
    },
  }));
  registry.register(command({ output: jsonOutput,
    id: 'page.context', description: contextCapability.description + '\nUse when: checking which page, item, tab, or history direction is currently active before navigating or interacting with the screen.\nDon\'t use when: listing all available pages — use navigation.list instead; or changing pages — use navigation.open, navigation.back, or navigation.forward instead.\nArguments: None (empty object {}).\nReturns: Current live page context and navigation state for the active workspace.\nSide effects: None; read-only.\nFails when: Input validation fails (INPUT) or the command is unavailable (UNAVAILABLE).\nKeywords: current page, screen context, where am I.\nExamples: "What page am I looking at right now?"; "Can I go back to the previous screen?"', input: emptyInput, risk: 'read',
    apply: (_, caller) => bindNavigation(ports, caller).execute(contextCapability.id),
  }));
  registry.register(command({ output: jsonOutput,
    id: 'navigation.open', description: 'Open a workspace page, tab, or saved item in the desktop app.\nUse when: navigating the user to a workspace page, switching to a published tab (such as {"page":"stickies"} or {"page":"needs-you"}), or opening a saved record by ID or slug.\nDon\'t use when: opening a specific sticky — use task.open instead; opening a file — use files.open instead; opening a PDF — use pdf.open instead; opening the assistant dock — use assistant.open instead; or listing valid pages — use navigation.list instead.\nArguments: page (exact page ID from navigation.list, label alias, "stickies", "needs-you", or "slides/<id>"), optional item (saved record ID or slug) or entity ({type, id}), and optional tab (published tab ID from navigation.list). To show one record of a saved view\'s Collection, also give row (the record ID). Provide page, item, or entity; do not combine item with entity or tab with query.tab.\nReturns: On success, {ok: true, selection, label, href, entity, nextAction, warning?}; on invalid target, {ok: false, code: "invalid_destination" | "invalid_tab" | "unknown_item", validIds, message, example, field, validEntityTypes}.\nSide effects: Navigates the desktop workspace to the requested destination and updates run workspace context; does not modify saved records.\nFails when: Input schema fails (INPUT), undo is in progress (BUSY), or the target is invalid (returns ok: false with invalid_destination, invalid_tab, or unknown_item).\nKeywords: open page, navigate, go to screen.\nExamples: "Take me to the Memory page"; "Open the Needs you tab in Tasks."',
    input: navigationInput, inputSchema: z.toJSONSchema(canonicalNavigationInput), example: { page: 'memory' }, risk: 'local-reversible',
    apply: (input, caller) => openNavigation(ports, caller, input),
  }));
  for (const direction of ['back', 'forward'] as const) {
    registry.register(command({ output: jsonOutput, id: 'navigation.' + direction, description: `Move one step ${direction} in the desktop app page history.\nUse when: returning ${direction} to a recently visited workspace screen.\nDon't use when: opening a specific page by ID — use navigation.open instead; reloading the current page — use navigation.reload instead; or checking whether ${direction} history is available — use page.context instead.\nArguments: None (empty object {}).\nReturns: History navigation result from stepHistory.\nSide effects: Navigates the active workspace view ${direction} in browser history; does not alter saved data.\nFails when: Input validation fails (INPUT), undo is running (BUSY), or the command is unavailable (UNAVAILABLE).\nKeywords: go ${direction}, page history, ${direction} button.\nExamples: "Go ${direction} to the page I was just on"; "Step ${direction} in my workspace history."`,
      input: emptyInput, risk: 'local-reversible', apply: (_, caller) => movePage(caller, () => commands.stepHistory(direction)) }));
  }
  registry.register(command({ output: jsonOutput, id: 'navigation.reload',
    description: 'Reload the current workspace page view to display fresh data without restarting the app.\nUse when: the current page looks stale and needs a refresh, like clicking the top-bar reload button.\nDon\'t use when: navigating to another page — use navigation.open instead; or stepping through history — use navigation.back or navigation.forward instead.\nArguments: None (empty object {}).\nReturns: Reload result from reloadPage.\nSide effects: Reloads the active page view; keeps the current page, chat, and unsaved app settings, and does not restart the app.\nFails when: Input validation fails (INPUT), undo is running (BUSY), or the command is unavailable (UNAVAILABLE).\nKeywords: refresh page, reload view, update screen.\nExamples: "Refresh this page so I see the latest items"; "Reload the current screen."',
    input: emptyInput, risk: 'local-reversible', apply: (_, caller) => movePage(caller, () => commands.reloadPage()) }));
  for (const type of ['open', 'close', 'toggle'] as const) {
    registry.register(command({ output: jsonOutput, id: 'assistant.' + type, description: `${type} the docked assistant panel on the current workspace page.\nUse when: the user asks to ${type} the side assistant panel in the current tab.\nDon't use when: repositioning the launcher corner — use assistant.move instead; or navigating to a workspace page — use navigation.open instead.\nArguments: None (empty object {}).\nReturns: Updated assistant dock state for the current tab.\nSide effects: Changes assistant dock visibility (${type}) in the current tab; does not modify chat history or workspace records.\nFails when: Input validation fails (INPUT), undo is running (BUSY), or the command is unavailable (UNAVAILABLE).\nKeywords: ${type} assistant, chat dock, side panel.\nExamples: "Can you ${type} the assistant sidebar?"; "${type} the chat panel on this page."`,
      input: emptyInput, risk: 'local-reversible', apply: (_, caller) => {
        commands.setAssistant({ type, byAgent: caller.actor === 'agent' }, { inCurrentTab: true });
        return { type };
      } }));
  }
  registry.register(command({ output: jsonOutput, id: 'assistant.move', description: 'Move the docked assistant launcher to a remembered corner of the workspace.\nUse when: the user wants the floating assistant button repositioned to a different corner.\nDon\'t use when: opening, closing, or toggling the assistant dock — use assistant.open, assistant.close, or assistant.toggle instead.\nArguments: corner (target screen corner accepted by assistantMove).\nReturns: Updated assistant launcher placement state.\nSide effects: Moves and remembers the launcher corner in the current tab; does not change open/closed state or chat data.\nFails when: corner is invalid (INPUT), undo is running (BUSY), or the command is unavailable (UNAVAILABLE).\nKeywords: move assistant button, launcher corner, reposition chat icon.\nExamples: "Move the assistant button to the bottom left"; "Put the chat launcher in the other corner."',
    input: assistantMove, risk: 'local-reversible', apply: ({ corner }) => commands.setAssistant({ type: 'move', corner }, { inCurrentTab: true }) }));
}
