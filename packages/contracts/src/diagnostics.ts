import { z } from 'zod';

export const issueId = z.string().regex(/^ERR-(?:[A-F0-9]{4}-){3}[A-F0-9]{4}$/u);
export const screenId = z.enum([
  'shell', 'workspace', 'chat', 'assistant', 'dashboard', 'calendar', 'tasks', 'notes', 'files',
  'library', 'media', 'pdfs', 'sheets', 'slides', 'design', 'views', 'settings', 'activity',
  'notifications', 'messaging', 'schedules', 'memory', 'secrets', 'plugins', 'skills', 'integrations',
]);
export const renderCrash = z.strictObject({ id: issueId, screen: screenId, code: z.literal('RENDER_CRASH') });
export type RenderCrash = z.infer<typeof renderCrash>;
export const incidentRecord = z.strictObject({
  id: issueId, operation: z.string(), time: z.string(), durationMs: z.int().positive().optional(), screen: screenId.optional(),
  code: z.enum(['INCIDENT', 'RENDER_CRASH', 'TEST_ERROR', 'MAIN_STALL']),
});
export type IncidentRecord = z.infer<typeof incidentRecord>;
export const pageReloadEvent = 'difm.diagnostics.page_reload';
export const renderRecoveryEvent = 'difm.diagnostics.page_recover';
