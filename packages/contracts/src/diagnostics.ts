import { z } from 'zod';

export const issueId = z.string().regex(/^ERR-(?:[A-F0-9]{4}-){3}[A-F0-9]{4}$/u);
export const screenId = z.enum([
  'shell', 'workspace', 'chat', 'assistant', 'dashboard', 'calendar', 'tasks', 'notes', 'files',
  'library', 'media', 'pdfs', 'sheets', 'slides', 'views', 'settings', 'activity',
  'notifications', 'messaging', 'schedules', 'memory', 'secrets', 'plugins', 'skills', 'connectors', 'integrations',
]);
// Only fixed reporter steps and known failure classes can reach the local incident history.
export const incidentStep = z.enum(['Run tool', 'Run nested tool', 'Run MCP tool', 'Apply batch item',
  'Check command contract', 'Describe command contract', 'Dispatch tool request', 'Settle tool request']);
export const incidentCause = z.enum(['TypeError', 'RangeError', 'ReferenceError', 'SyntaxError', 'TimeoutError',
  'ToolExecutionFailure', 'Error(ENOENT)', 'Error(EACCES)', 'Error(ENOSPC)', 'Error(ECONNREFUSED)', 'Error(ETIMEDOUT)', 'Error(ERR_SQLITE_ERROR)',
  'Error(DIFM_PLUGIN_FILE)', 'Error(DIFM_PLUGIN_CARDS)', 'ScreenFileNotLoaded', 'other']);
// A crashed screen says only which kind of fault it was. Messages and stacks can hold the person's own words.
export const renderCrashCause = incidentCause.extract(['TypeError', 'RangeError', 'ReferenceError', 'SyntaxError', 'ScreenFileNotLoaded', 'other']);
export const renderCrash = z.strictObject({ id: issueId, screen: screenId, code: z.literal('RENDER_CRASH'), cause: renderCrashCause.optional() });
export type RenderCrash = z.infer<typeof renderCrash>;
// Electron's process-exit details as fixed labels. `clean-exit` is a normal end and never an incident.
export const processExitReason = z.enum(['abnormal-exit', 'killed', 'crashed', 'oom', 'launch-failed', 'integrity-failure', 'memory-eviction', 'unknown']);
export const childProcessType = z.enum(['utility', 'zygote', 'sandbox-helper', 'gpu', 'pepper-plugin', 'pepper-plugin-broker', 'unknown']);
export const incidentRecord = z.strictObject({
  processType: childProcessType.optional(), reason: processExitReason.optional(),
  // Signed or unsigned 32-bit: Windows reports crash codes above the signed range.
  exitCode: z.int().min(-2_147_483_648).max(4_294_967_295).optional(),
  runStartedAt: z.iso.datetime().optional(),
  runVersion: z.string().regex(/^\d{1,5}\.\d{1,5}\.\d{1,5}(?:-(?:alpha|beta|rc)(?:\.\d{1,5})?)?$/u).optional(),
  tool: z.string().regex(/^[a-zA-Z][\w.:-]{0,127}$/u).optional(), step: incidentStep.optional(), cause: incidentCause.optional(),
  id: issueId, operation: z.string(), time: z.string(), durationMs: z.int().positive().optional(), screen: screenId.optional(),
  code: z.enum(['INCIDENT', 'RENDER_CRASH', 'TEST_ERROR', 'MAIN_STALL']),
});
export type IncidentRecord = z.infer<typeof incidentRecord>;
export const pageReloadEvent = 'difm.diagnostics.page_reload';
export const renderRecoveryEvent = 'difm.diagnostics.page_recover';
