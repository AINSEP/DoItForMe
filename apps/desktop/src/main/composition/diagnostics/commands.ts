import { memorySnapshot } from '../../../contracts/diagnostics-memory.ts';
import { z } from 'zod';
import { incidentCause, issueId, type IncidentRecord, renderCrash } from '../../../contracts/diagnostics.ts';
import { command, type DesktopRegistry } from '../../commands/service.ts';
import { RequestRefusal } from './catalog.ts';
import type { AppValues } from '../../app-values.ts';
import type { Diagnostics } from './index.ts';

const causes = {
  INCIDENT: 'Unexpected operation failure', RENDER_CRASH: 'Renderer crash',
  TEST_ERROR: 'Diagnostic test', MAIN_STALL: 'Main process stall',
} satisfies Record<IncidentRecord['code'], string>;
const publicIncident = z.strictObject({
  id: issueId, operation: z.string(), tool: z.string().nullable(), step: z.string(),
  cause: z.union([incidentCause, z.enum(Object.values(causes))]), time: z.string(),
});
const tracedIncident = publicIncident.extend({
  trace_id: z.string().regex(/^[a-f0-9]{32}$/u).optional(), span_id: z.string().regex(/^[a-f0-9]{16}$/u).optional(),
});

const empty = z.strictObject({});
const reference = z.strictObject({ id: issueId });

type IncidentPorts = {
  registry: DesktopRegistry; diagnostics: Diagnostics; values: Pick<AppValues, 'read'>;
};
function bindIncidentReads({ registry, diagnostics, values }: IncidentPorts) {
  const incidentSummary = diagnostics.traceFile ? tracedIncident : publicIncident;
  const { log } = diagnostics;
  diagnostics.bindToolLookup((id) => Boolean(registry.describe(id)));
  const requireAccess = () => {
    if (values.read({ key: 'aiErrorDetails' }) === false) throw new RequestRefusal('ERROR_DETAILS_OFF');
  };
  const summarize = ({ id, operation, code, time, tool, step, cause }: IncidentRecord) => {
    const span = diagnostics.incidentSpan(id);
    return { id, operation, tool: tool ?? registry.describe(operation)?.id ?? null, step: step ?? operation,
      cause: cause ?? causes[code], time, ...(span ? { trace_id: span.traceId, span_id: span.spanId } : {}) };
  };
  registry.register(command({
    id: 'diagnostics.errors.list', risk: 'read', description: 'List recent incidents with ERR ID, operation, tool, failed step, safe cause and time. Requires aiErrorDetails in Settings.',
    input: z.strictObject({ limit: z.number().int().min(1).max(100).default(25) }),
    output: z.array(incidentSummary), apply: ({ limit }) => {
      requireAccess();
      return log.list(limit).map(summarize);
    },
  }));
  registry.register(command({
    id: 'diagnostics.errors.get', risk: 'read', description: 'Look up a redacted error record or retrieve its shareable ERR reference.',
    input: reference, example: { id: 'ERR-0000-0000-0000-0000' }, output: incidentSummary, apply: ({ id }) => {
      requireAccess();
      const entry = log.get(id);
      if (!entry) throw new RequestRefusal('NOT_FOUND');
      return summarize(entry);
    },
  }));
}

export function bindDiagnosticsCommands(ports: IncidentPorts) {
  bindIncidentReads(ports);
  const { registry, diagnostics } = ports;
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
