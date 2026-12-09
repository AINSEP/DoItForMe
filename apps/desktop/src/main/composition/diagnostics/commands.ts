import { memorySnapshot } from '../../../contracts/diagnostics-memory.ts';
import { z } from 'zod';
import { issueId, incidentRecord, renderCrash } from '../../../contracts/diagnostics.ts';
import { command, type DesktopRegistry } from '../../commands/service.ts';
import { RequestRefusal } from './catalog.ts';
import type { Diagnostics } from './index.ts';

const empty = z.strictObject({});
const reference = z.strictObject({ id: issueId });

export function bindDiagnosticsCommands({ registry, diagnostics }: { registry: DesktopRegistry; diagnostics: Diagnostics }) {
  const { log } = diagnostics;
  registry.register(command({
    id: 'diagnostics.errors.list', risk: 'read', description: 'List recent redacted DIFM error references in this workspace.',
    input: z.strictObject({ limit: z.number().int().min(1).max(100).default(25) }),
    output: z.array(incidentRecord), apply: ({ limit }) => log.list(limit),
  }));
  registry.register(command({
    id: 'diagnostics.errors.get', risk: 'read', description: 'Look up a redacted error record or retrieve its shareable ERR reference.',
    input: reference, example: { id: 'ERR-0000-0000-0000-0000' }, output: incidentRecord, apply: ({ id }) => {
      const entry = log.get(id);
      if (!entry) throw new RequestRefusal('NOT_FOUND');
      return entry;
    },
  }));
  registry.register(command({
    id: 'diagnostics.errors.sendTest', risk: 'read', description: 'Record exactly one synthetic incident and send it through configured diagnostics ports.',
    input: empty, output: reference, apply: () => ({
      id: diagnostics.incident({ operation: 'difm.test_error', attributes: { code: 'TEST_ERROR' } }).errorId,
    }),
  }));
  registry.register(command({
    id: 'diagnostics.page.reload', risk: 'read', description: 'Reload the current workspace page without restarting DIFM.',
    input: empty, output: z.strictObject({ requested: z.literal(true) }), apply: (_input, caller) => {
      if (caller.actor === 'agent') {
        if (!caller.chatScope?.reloadPage) throw new RequestRefusal('NO_LIVE_PAGE');
        caller.chatScope.reloadPage();
      }
      return { requested: true as const };
    },
  }));
  registry.register(command({
    id: 'diagnostics.render.record', risk: 'read', uiOnly: true,
    humanStep: { reason: 'transport', hint: 'Internal crash notification carrying the reference shown by the renderer.' },
    description: 'Record a redacted renderer fault reference.', input: renderCrash, output: reference,
    apply: (input) => ({ id: diagnostics.renderCrash(input).errorId }),
  }));
}

export function bindMemoryDiagnosticsCommand(registry: DesktopRegistry, read: (input: { panelOpen: boolean }) => Promise<import('../../../contracts/diagnostics-memory.ts').MemorySnapshot>) {
  registry.register(command({
    id: 'diagnostics.memory.get', risk: 'read',
    description: 'Read DIFM host memory and CPU by process, including its biggest process and resource warnings. Only this app and its child processes are included. Null is unavailable and RSS is approximate. Browser mode cannot include an independently launched browser.',
    input: z.strictObject({ panelOpen: z.boolean().default(false) }), output: memorySnapshot, apply: read,
  }));
}
