import { memorySnapshot } from '../../../contracts/diagnostics-memory.ts';
import { z } from 'zod';
import { incidentCause, incidentRecord, issueId, type IncidentRecord, renderCrash } from '../../../contracts/diagnostics.ts';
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
  processType: incidentRecord.shape.processType, reason: incidentRecord.shape.reason, exitCode: incidentRecord.shape.exitCode,
  runStartedAt: incidentRecord.shape.runStartedAt, runVersion: incidentRecord.shape.runVersion,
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
  // What is left after the named fields are the optional process-exit labels.
  const summarize = ({ id, operation, code, time, tool, step, cause, durationMs: _duration, screen: _screen, ...exit }: IncidentRecord) => {
    const span = diagnostics.incidentSpan(id);
    return { ...exit, id, operation, tool: tool ?? registry.describe(operation)?.id ?? null, step: step ?? operation,
      cause: cause ?? causes[code], time, ...(span ? { trace_id: span.traceId, span_id: span.spanId } : {}) };
  };
  registry.register(command({
    id: 'diagnostics.errors.list', risk: 'read', description: 'List recent redacted app error incidents with their ERR ID, operation, tool, failed step, safe cause, and timestamp.\nUse when: diagnosing recent failures, finding an ERR reference ID, or inspecting what failed in the app.\nDon\'t use when: fetching one specific error ID you already have — use diagnostics.errors.get instead; checking recent successful/failed tool attempts — use activity.list instead; checking CPU or RAM usage — use diagnostics.memory.get instead.\nArguments: optional limit (integer 1-100, default 25).\nReturns: array of incident summaries with id (ERR-...), operation, tool (string or null), step, cause, time, and optional trace_id/span_id when tracing is enabled; process incidents (process.renderer_gone, process.child_gone) add reason, exitCode and processType, and process.unclean_exit (the previous run ended without a normal quit) adds runStartedAt and runVersion; pass id to diagnostics.errors.get.\nSide effects: none (read-only); does NOT modify logs or settings.\nFails when: limit is out of 1-100 or unknown fields are passed (INPUT), or aiErrorDetails is turned off in Settings (ERROR_DETAILS_OFF / DIFM_ERROR_DETAILS_OFF).\nKeywords: list app errors, recent crashes, error log. Example requests: "Show me the latest errors in the app"; "Why did my last action fail?".',
    input: z.strictObject({ limit: z.number().int().min(1).max(100).default(25) }),
    output: z.array(incidentSummary), apply: ({ limit }) => {
      requireAccess();
      return log.list(limit).map(summarize);
    },
  }));
  registry.register(command({
    id: 'diagnostics.errors.get', risk: 'read', description: 'Look up a single redacted error incident record by its ERR reference ID.\nUse when: the user shares an ERR-xxxx-xxxx-xxxx-xxxx code or you want full safe summary details for one ID from diagnostics.errors.list.\nDon\'t use when: browsing recent errors without an ID — use diagnostics.errors.list instead; checking general tool history — use activity.list instead.\nArguments: id (required ERR reference matching issueId, e.g. ERR-0000-0000-0000-0000).\nReturns: incident summary object with id, operation, tool (string or null), step, cause, time, optional trace_id/span_id, and for process incidents the optional reason, exitCode, processType, runStartedAt, runVersion.\nSide effects: none (read-only); does NOT modify diagnostic logs.\nFails when: id has an invalid format (INPUT), aiErrorDetails is disabled in Settings (ERROR_DETAILS_OFF / DIFM_ERROR_DETAILS_OFF), or the ID is not in the local log (NOT_FOUND / DIFM_NOT_FOUND).\nKeywords: lookup error code, inspect ERR id, error details. Example requests: "Look up error ERR-1234-5678-90AB-CDEF"; "What happened on that error reference?".',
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
    id: 'diagnostics.errors.sendTest', risk: 'read', description: 'Record one synthetic diagnostic test incident and dispatch it through configured diagnostics ports.\nUse when: verifying that local error logging and configured diagnostics telemetry ports are receiving incidents.\nDon\'t use when: reading real application failures — use diagnostics.errors.list or diagnostics.errors.get instead.\nArguments: none; pass an empty object {}.\nReturns: object with id (ERR reference string for the recorded TEST_ERROR incident).\nSide effects: appends one synthetic difm.test_error incident with code TEST_ERROR to the diagnostics log and configured ports; does NOT crash or reload the app.\nFails when: unexpected fields are supplied (INPUT).\nKeywords: test error logging, synthetic incident, check diagnostics. Example requests: "Send a test error to verify diagnostics"; "Trigger a diagnostic test event".',
    input: empty, output: reference, apply: () => ({
      id: diagnostics.incident({ operation: 'difm.test_error', attributes: { code: 'TEST_ERROR' } }).errorId,
    }),
  }));
  registry.register(command({
    id: 'diagnostics.page.reload', risk: 'read', description: 'Reload the active workspace page to recover from a UI glitch without restarting Do It For Me.\nUse when: the user asks to reload or remount a stuck or crashed workspace page while keeping the app running.\nDon\'t use when: navigating to a different page — use navigation.open instead; reloading a browser tab — use tab.navigate instead.\nArguments: none; pass an empty object {}.\nReturns: object with requested: true.\nSide effects: triggers a reload of the current live workspace page in the renderer; does NOT restart the main process or alter saved workspace data.\nFails when: unexpected fields are passed (INPUT), or an agent calls it from a chat with no live workspace page (NO_LIVE_PAGE / DIFM_NO_LIVE_PAGE).\nKeywords: reload crashed page, remount screen, refresh workspace ui. Example requests: "Reload this stuck page without restarting the app"; "Remount the current screen".',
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
    description: 'Record a redacted renderer crash reference forwarded from the trusted UI.\nUse when: internal renderer crash boundary reports a fixed crash code, screen label and optional cause from a closed list (UI-only transport step).\nDon\'t use when: reading logged incidents from chat — use diagnostics.errors.list or diagnostics.errors.get instead; triggering a test incident — use diagnostics.errors.sendTest instead.\nArguments: renderCrash payload (fixed crash code, screen label, and reference from the trusted renderer).\nReturns: object with id (ERR reference string).\nSide effects: appends a redacted RENDER_CRASH incident to local diagnostics; agents cannot invoke it directly (uiOnly).\nFails when: called by an agent (HUMAN_REQUIRED / human_action_required) or payload fails renderCrash schema (INPUT).\nKeywords: record renderer crash, ui fault log, screen crash reference. Example requests: "Record a renderer crash reference"; "Log a UI boundary fault".', input: renderCrash, output: reference,
    apply: (input) => ({ id: diagnostics.renderCrash(input).errorId }),
  }));
}

export function bindMemoryDiagnosticsCommand(registry: DesktopRegistry, read: (input: { panelOpen: boolean }) => Promise<import('../../../contracts/diagnostics-memory.ts').MemorySnapshot>) {
  registry.register(command({
    id: 'diagnostics.memory.get', risk: 'read',
    description: 'Read live Do It For Me host memory and CPU usage broken down by app and child process.\nUse when: checking whether the app or its agent/helper child processes are using high RAM or CPU or triggering resource warnings.\nDon\'t use when: checking application error logs — use diagnostics.errors.list instead.\nArguments: optional panelOpen (boolean, default false; controls host polling hint).\nReturns: MemorySnapshot with rssBytes (nullable int), cpuPercent (nullable number), memoryMetric, memoryWarning, cpuWarning, pollIntervalMs, and groups ("app" and "children", each with metrics and processes [{ pid, name, role, rssBytes, cpuPercent, memoryMetric, memoryWarning, cpuWarning }]). Null indicates an unavailable metric; RSS is approximate; browser mode excludes independently launched browsers.\nSide effects: none (read-only process metrics sample); does NOT kill or restart processes.\nFails when: panelOpen is not a boolean or unknown keys are provided (INPUT).\nKeywords: app memory usage, cpu usage, resource monitor. Example requests: "How much memory is Do It For Me using right now?"; "Check if any background helper is spiking CPU".',
    input: z.strictObject({ panelOpen: z.boolean().default(false) }), output: memorySnapshot, apply: read,
  }));
}
