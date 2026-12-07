import { PAGE_CAPABILITIES, resolvePageNavigation } from '@jini-ai/agentic/core';
import type { AgentNavigationScreen, PageEntityLookup } from '@jini-ai/core/contracts/site/agentic';
import { z } from 'zod';
import { assistantMove } from '../../features/command-gate/contracts/index.ts';
import type { DifmPanel } from '@difm/contracts';
import { readWorkspaceContext, sectionsFor } from '../../contracts/workspace-context.ts';
import { updateRunWorkspace } from '../desktop-agent-turn-policy.ts';
import { emptyInput, jsonOutput, command } from './actions.ts';
import type { CommandCaller, DesktopCommands } from './service.ts';

const navigationInput = z.strictObject({
  page: z.string().min(1).max(200),
  entity: z.strictObject({ type: z.string().min(1).max(32), id: z.string().min(1).max(512) }).optional(),
  query: z.record(z.string().max(24), z.string().max(512)).optional(),
});
const baseDescription = PAGE_CAPABILITIES.find(({ id }) => id === 'page.navigate')!.description;

type Target = { type: string; routeTemplate: string; queryKey?: string };
function targetFor(page: string): Target | undefined {
  if (page === 'tasks' || page === 'work-inbox' || page.startsWith('tasks-')) return { type: 'task', routeTemplate: '/' + page, queryKey: 'task' };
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
  const tab = id === 'folders' ? ['viewer'] : sectionsFor(readWorkspaceContext('#/' + id)?.page ?? 'chat');
  return { ...(tab.length ? { tab } : {}), ...(id === 'calendar' ? { date: null } : {}),
    ...(id === 'folders' ? { folder: null } : {}), ...(queryKey ? { [queryKey]: null } : {}) };
}

function screenTargets(id: string, target?: Target) {
  if (!target) return [];
  return id === 'office-docs' ? [target, { ...target, type: 'note' }] : [target];
}

function screenFor({ id, description, nav, render }: DifmPanel): AgentNavigationScreen {
  const target = targetFor(id);
  return { id, label: nav?.label ?? render.title, description: description ?? '', path: '/' + id,
    routeTemplates: target ? [target.routeTemplate] : [], entityTargets: screenTargets(id, target),
    allowedQueryParams: screenQueries(id, target?.queryKey) };
}

type Ports = {
  commands: DesktopCommands;
  panels: () => readonly DifmPanel[];
  lookupEntity: (caller: CommandCaller) => PageEntityLookup;
};

function openPage({ commands, panels, lookupEntity }: Ports) {
  return async ({ page, entity, query }: z.output<typeof navigationInput>, caller: CommandCaller) => {
    const screens = panels().map(screenFor);
    const screen = screens.find(({ id }) => page === id);
    if (!screen) throw new Error('Use a page ID from navigation.list. For plugin page access, use template.search.');
    const target = targetFor(page);
    // Record and date query keys are produced only by the authorized lookup, never taken from model input.
    if (Object.keys(query ?? {}).some((key) => key !== 'tab')) throw new Error('Only a published tab may be passed in query. Use entity to select a record.');
    const { path, nextAction } = await resolvePageNavigation({ screen, input: { entity, query } }, {
      lookupEntity: async (input) => {
        const record = await lookupEntity(caller)(input);
        if (!record) return null;
        return target?.queryKey && record.params.id
          ? { ...record, query: { ...record.query, [target.queryKey]: record.params.id } }
          : record;
      },
    });
    caller.signal?.throwIfAborted();
    if (caller.chatScope?.openPage) {
      caller.chatScope.openPage(path.slice(1));
      updateRunWorkspace(caller.chatScope, readWorkspaceContext('#' + path));
    } else {
      commands.navigate({ page: path.slice(1) });
    }
    return { page, label: screen.label, href: '#' + path, ...(entity && { entity }), ...(nextAction && { nextAction }) };
  };
}

export function registerNavigation(ports: Ports) {
  const { commands, panels } = ports;
  const { registry } = commands;
  registry.register(command({ output: jsonOutput,
    id: 'navigation.list', description: 'List the available Do It For Me pages, their IDs and supported entity types.', input: emptyInput, risk: 'read',
    apply: () => panels().map(screenFor).map(({ id, label, description, entityTargets, allowedQueryParams }) =>
      ({ id, label, description, entityTypes: entityTargets.map(({ type }) => type), tabs: allowedQueryParams.tab ?? [] })),
  }));
  registry.register(command({ output: jsonOutput,
    id: 'navigation.open', description: baseDescription.split('\n')[0] +
      ' Get the exact page ID and supported entity types from navigation.list. Pass entity {type, id} to select the saved record or query {tab} for a settings section. For a file, pass the file item key as entity.id on folders, or use files.open. For a PDF use pdf.open or pdf.start_signing.',
    input: navigationInput, risk: 'local-reversible', apply: openPage(ports),
  }));
  for (const direction of ['back', 'forward'] as const) {
    registry.register(command({ output: jsonOutput, id: 'navigation.' + direction, description: `Go ${direction} in the app page history. Use get_page_context to check whether that direction is available.`,
      input: emptyInput, risk: 'local-reversible', apply: () => commands.stepHistory(direction) }));
  }
  for (const type of ['open', 'close', 'toggle'] as const) {
    registry.register(command({ output: jsonOutput, id: 'assistant.' + type, description: type + ' the docked assistant on the workspace page.',
      input: emptyInput, risk: 'local-reversible', apply: () => commands.setAssistant({ type }, { inCurrentTab: true }) }));
  }
  registry.register(command({ output: jsonOutput, id: 'assistant.move', description: 'Move the assistant launcher to a remembered corner.',
    input: assistantMove, risk: 'local-reversible', apply: ({ corner }) => commands.setAssistant({ type: 'move', corner }, { inCurrentTab: true }) }));
}
