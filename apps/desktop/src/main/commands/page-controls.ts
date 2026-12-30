import { PAGE_CAPABILITIES, type PageContext } from '@jini-ai/agentic/core';
import { ToolInputError } from '@jini-ai/core';
import type { PageContextSnapshot } from '@difm/contracts';
import type { LivePageOperation } from '../../contracts/live-document.ts';
import { z } from 'zod';
import { readWorkspaceContext } from '../../contracts/workspace-context.ts';
import { redactData } from '../../contracts/redaction.ts';
import { updateRunWorkspace } from '../desktop-agent-turn-policy.ts';
import { jsonResult } from '@difm/commands';
import { command, type CommandCaller, type DesktopRegistry } from './service.ts';

// Limit the renderer bridge to capabilities already exposed on DIFM's published controls.
const controls = ['page.find_elements', 'page.click', 'page.fill', 'page.select_option', 'page.scroll_to', 'page.highlight'] as const;
// Each control needs its own request: a sentence shared by all of them cannot lead search to any one.
const requests: Record<(typeof controls)[number], string> = {
  'page.find_elements': 'Find the Save button on this page',
  'page.click': 'Click the Save button on this page',
  'page.fill': 'Type Dana into the name field on this page',
  'page.select_option': 'Choose Open in the status dropdown on this page',
  'page.scroll_to': 'Scroll down to the totals on this page',
  'page.highlight': 'Highlight the Export button so I can see where it is',
};
const schema = z.record(z.string(), z.unknown());

export async function readLivePage({ capabilityId, input }: Omit<LivePageOperation, 'type'>, { chatScope, signal }: CommandCaller) {
  if (!chatScope?.pageControl) throw new ToolInputError({ message: 'Keep the app chat open to operate its current page.' });
  if (JSON.stringify(input) !== JSON.stringify(redactData(input))) throw new ToolInputError({ message: 'Enter sensitive values yourself.' });
  const reply = await chatScope.pageControl({ capabilityId, input }, signal);
  const { snapshot } = reply;
  if (snapshot) updateRunWorkspace(chatScope, snapshot.workspace ?? readWorkspaceContext(snapshot.route), snapshot.assistant);
  return reply;
}

function selectedRecord(workspace: PageContextSnapshot['workspace'], assistant: PageContextSnapshot['assistant']) {
  const recordId = workspace?.recordId;
  return workspace?.viewer?.active ?? assistant?.object ?? (recordId ? { id: recordId } : null);
}

function readOpenRecord(snapshot: PageContextSnapshot) {
  const { workspace, assistant } = snapshot;
  const current = selectedRecord(workspace, assistant);
  const visibleId = current?.id;
  const records = snapshot.routeRecords;
  const record = visibleId ? records?.find(({ id }) => id === visibleId) : records?.[0];
  return record ? { ...current, ...record } : current;
}

export async function readNavigationContext(caller: CommandCaller): Promise<PageContext> {
  const { snapshot } = await readLivePage({ capabilityId: 'page.context', input: {} }, caller);
  if (!snapshot) throw new ToolInputError({ message: 'The current page was not observed. Keep the app chat open and retry.' });
  const { route, tab, selection, assistant, visibleEntities } = snapshot;
  // DIFM owns record and selection semantics. Jini projects these observations onto the public shape.
  return redactData({ route, tab, openRecord: jsonResult(readOpenRecord(snapshot)), selection: jsonResult(selection ?? assistant?.object),
    visibleItems: visibleEntities.map(({ id }, index) => ({ id, position: index + 1 })) });
}

export function registerPageControls(registry: DesktopRegistry) {
  for (const id of ['get_page_context', ...controls] as const) {
    const capabilityId = id === 'get_page_context' ? 'page.find_elements' : id;
    const capability = PAGE_CAPABILITIES.find((entry) => entry.id === capabilityId)!;
    registry.register(command({
      id, input: schema, inputSchema: { ...capability.inputSchema }, risk: capability.risk === 'read' ? 'read' : 'local-reversible',
      output: z.unknown(), outputSchema: { type: 'object' },
      description: id === 'get_page_context' ? capability.description +
        ' Also returns the selected record with its ID and slug, visible IDs and revisions, workspace route and tab. Live context includes pageHistory (canGoBack and canGoForward), the assistant dock state, and the effective navigation layout and folder tree width where applicable. On Chat, previousWorkspace refers to the last workspace page in this window. Re-read after navigating.\nUse when: reading the full live snapshot of the active workspace page, visible controls, selected record, revisions, and history state before clicking, filling, or navigating.\nDon\'t use when: reading only minimal navigation context — use page.context instead; listing all app pages — use navigation.list instead; or acting on a control — use page.click, page.fill, page.select_option, page.scroll_to, or page.highlight instead.\nArguments: Optional filter/query parameters defined in inputSchema (do not supply sensitive secret values).\nReturns: Redacted live snapshot merged with matched page elements, selected record, route/tab, pageHistory, assistant object, and live: true.\nSide effects: Updates the run’s observed workspace context; does not modify page data or trigger clicks.\nFails when: App chat is closed or sensitive values are passed (ToolInputError), input is invalid (INPUT), or command is unavailable (UNAVAILABLE).\nKeywords: inspect current page, page snapshot, visible controls. Examples: "What is currently selected and visible on my screen?"; "Check the buttons and fields on this page."'
        : capability.description +
        `\nUse when: operating the active desktop workspace page via ${id} using target IDs observed from get_page_context or page.find_elements.\nDon't use when: reading the full live page snapshot and route metadata — use get_page_context instead; or navigating to another workspace screen — use navigation.open instead.\nArguments: Control parameters matching this tool's inputSchema (never pass sensitive/secret values).\nReturns: Redacted result returned by the active renderer for ${id}.\nSide effects: ${capability.risk === 'read' ? 'None; read-only inspection (updates observed workspace context).' : `Applies the ${id} UI action on the current workspace page and updates observed workspace context.`}\nFails when: App chat is closed or sensitive values are passed (ToolInputError), input fails validation (INPUT), undo is running (BUSY), or command is unavailable (UNAVAILABLE).\nKeywords: page control, ${id.replace('page.', '').replaceAll('_', ' ')}, live UI action. Examples: "Perform ${id.replace('page.', '').replaceAll('_', ' ')} on the current screen"; "${requests[id]}."`,
      apply: async (args, caller) => {
        const { result, snapshot } = await readLivePage({ capabilityId, input: args }, caller);
        return redactData(id === 'get_page_context' && snapshot ? { ...snapshot, ...(result as object), assistant: snapshot.assistant?.object ?? null, live: true } : result);
      },
    }));
  }
}
