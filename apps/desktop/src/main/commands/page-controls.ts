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
        ' Also returns the selected record with its ID and slug, visible IDs and revisions, workspace route and tab. Live context includes pageHistory (canGoBack and canGoForward), the assistant dock state, and the effective navigation layout and folder tree width where applicable. On Chat, previousWorkspace refers to the last workspace page in this window. Re-read after navigating.'
        : capability.description,
      apply: async (args, caller) => {
        const { result, snapshot } = await readLivePage({ capabilityId, input: args }, caller);
        return redactData(id === 'get_page_context' && snapshot ? { ...snapshot, ...(result as object), assistant: snapshot.assistant?.object ?? null, live: true } : result);
      },
    }));
  }
}
