import { PAGE_CAPABILITIES } from '@jini-ai/agentic/core';
import { z } from 'zod';
import { readWorkspaceContext } from '../../contracts/workspace-context.ts';
import { redactData } from '../../contracts/redaction.ts';
import { updateRunWorkspace } from '../desktop-agent-turn-policy.ts';
import { command, type DesktopRegistry } from './service.ts';

type Control = 'page.find_elements' | 'page.click' | 'page.fill' | 'page.select_option' | 'page.scroll_to' | 'page.highlight';
const schema = z.record(z.string(), z.unknown());

export function registerPageControls(registry: DesktopRegistry) {
  function bind({ id, capabilityId = id === 'get_page_context' ? 'page.find_elements' : id, risk, input }: {
    id: Control | 'get_page_context'; capabilityId?: Control; risk: 'read' | 'local-reversible'; input: typeof schema;
  }) {
    const capability = PAGE_CAPABILITIES.find((entry) => entry.id === capabilityId)!;
    registry.register(command({
      id, input, inputSchema: { ...capability.inputSchema }, risk,
      output: z.unknown(), outputSchema: { type: 'object' },
      description: id === 'get_page_context' ? capability.description +
        ' Also returns the selected record, visible IDs and revisions, workspace route and tab. Live context includes pageHistory (canGoBack and canGoForward), the assistant dock state, and the effective navigation layout and folder tree width where applicable. On Chat, previousWorkspace refers to the last workspace page in this window. Re-read after navigating.'
        : capability.description,
      apply: async (args, { chatScope, signal }) => {
        if (!chatScope?.pageControl) throw new Error('Keep the app chat open to operate its current page.');
        if (JSON.stringify(args) !== JSON.stringify(redactData(args))) throw new Error('Enter sensitive values yourself.');
        const { result, snapshot } = await chatScope.pageControl({ capabilityId, input: args }, signal);
        if (snapshot) updateRunWorkspace(chatScope, snapshot.workspace ?? readWorkspaceContext(snapshot.route), snapshot.assistant);
        return redactData(id === 'get_page_context' && snapshot ? { ...snapshot, ...(result as object), assistant: snapshot.assistant?.object ?? null, live: true } : result);
      },
    }));
  }
  bind({ id: 'get_page_context', input: schema, risk: 'read' });
  bind({ id: 'page.find_elements', input: schema, risk: 'read' });
  bind({ id: 'page.click', input: schema, risk: 'local-reversible' });
  bind({ id: 'page.fill', input: schema, risk: 'local-reversible' });
  bind({ id: 'page.select_option', input: schema, risk: 'local-reversible' });
  bind({ id: 'page.scroll_to', input: schema, risk: 'read' });
  bind({ id: 'page.highlight', input: schema, risk: 'read' });
}
