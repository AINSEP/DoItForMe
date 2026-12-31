import type { SlugSource } from './route-slug-store.ts';

export const appSlugSources: readonly SlugSource[] = [
  { family: 'office', table: 'office_items', title: 'row.title', when: 'row.trashed = 0' },
  { family: 'doc', table: 'office_items', title: 'row.title', when: "row.kind = 'Document' AND row.trashed = 0" },
  { family: 'sheet', table: 'office_items', title: 'row.title', when: "row.kind = 'Spreadsheet' AND row.trashed = 0" },
  { family: 'note', table: 'notes', title: 'row.title' },
  { family: 'sticky', table: 'notes', title: 'row.title', when: 'row.sticky IS NOT NULL' },
  { family: 'view', table: 'editable_views', title: "json_extract(row.draft,'$.spec.title')" },
  { family: 'task', table: 'tasks', title: 'row.title' },
  { family: 'folder', table: 'file_folders', title: 'row.name' },
  { family: 'library', table: 'library_items', title: 'row.name' },
  { family: 'pdf', table: 'library_items', title: 'row.name', when: "row.mime = 'application/pdf'" },
  { family: 'memory', table: 'memory_entries', title: 'NULL' },
  { family: 'schedule', table: 'scheduler_schedules', title: "json_extract(row.input,'$.name')" },
  { family: 'run', table: 'scheduler_runs', id: 'sequence', title: 'row.schedule_name' },
  // A separate capture key: databases that already watch the older event table must watch this one too.
  { family: 'event', capture: 'event_jini', table: 'agent_plugin_calendar_events', title: 'row.title',
    when: "row.workspace_id = 'difm' AND row.deleted_at IS NULL" },
  { family: 'notification', table: 'notifications_events', title: "json_extract(row.event,'$.title')" },
  { family: 'action-item', table: 'action_items', title: 'row.title' },
  { family: 'chart', table: 'saved_visualizations', title: "json_extract(row.spec,'$.chart.title')" },
];

export const chatSlugSources: readonly SlugSource[] = [
  { family: 'chat', table: 'ai_chats', title: 'row.title' },
  { family: 'phone', table: 'phone_runs', title: 'row.title' },
  { family: 'message', table: 'ai_chat_messages', title: 'NULL' },
  { family: 'approval', table: 'desktop_chat_approval_outcomes', id: 'cardId', title: 'NULL' },
];
