import { z } from 'zod';

export const issueId = z.string().regex(/^ERR-(?:[A-F0-9]{4}-){3}[A-F0-9]{4}$/u);
export const screenId = z.enum([
  'shell', 'workspace', 'chat', 'assistant', 'dashboard', 'calendar', 'tasks', 'notes', 'files',
  'library', 'media', 'pdfs', 'sheets', 'slides', 'views', 'settings', 'activity',
  'notifications', 'messaging', 'schedules', 'memory', 'secrets', 'plugins', 'skills', 'integrations',
]);
export const renderCrash = z.strictObject({ id: issueId, screen: screenId, code: z.literal('RENDER_CRASH') });
export type RenderCrash = z.infer<typeof renderCrash>;
// Only fixed reporter steps and known failure classes can reach the local incident history.
export const incidentStep = z.enum(['Run tool', 'Run nested tool', 'Run MCP tool', 'Apply batch item',
  'Check command contract', 'Describe command contract', 'Dispatch tool request', 'Settle tool request']);
export const incidentCause = z.enum(['TypeError', 'RangeError', 'ReferenceError', 'SyntaxError', 'TimeoutError',
  'ToolExecutionFailure', 'Error(ENOENT)', 'Error(EACCES)', 'Error(ENOSPC)', 'Error(ECONNREFUSED)', 'Error(ETIMEDOUT)', 'Error(ERR_SQLITE_ERROR)']);
export const incidentRecord = z.strictObject({
  tool: z.string().regex(/^[a-zA-Z][\w.:-]{0,127}$/u).optional(), step: incidentStep.optional(), cause: incidentCause.optional(),
  id: issueId, operation: z.string(), time: z.string(), durationMs: z.int().positive().optional(), screen: screenId.optional(),
  code: z.enum(['INCIDENT', 'RENDER_CRASH', 'TEST_ERROR', 'MAIN_STALL']),
});
export type IncidentRecord = z.infer<typeof incidentRecord>;
export const pageReloadEvent = 'difm.diagnostics.page_reload';
export const renderRecoveryEvent = 'difm.diagnostics.page_recover';
