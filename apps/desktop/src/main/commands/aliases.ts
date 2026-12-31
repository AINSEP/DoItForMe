import { CommandRefusal } from '@difm/commands';
// Historical input spellings and search terms only. Definitions own risk and visibility.
const historicNames = {
  import_todos: 'task.importTodos', import_tasks: 'task.importTodos',
  app_update_state: 'app.updateState',
  app_install_update: 'app.installUpdate',
  save_task_draft: 'task.saveDraft',
  log_task_event: 'task.log',
  read_task_answers: 'task.answers',
  read_site_notes: 'task.siteNotes',
  task_run_progress: 'taskRun.progress',
  task_run_skill: 'taskRun.skill',
  task_run_references: 'taskRun.references',
  task_run_draft: 'taskRun.draft',
  task_run_complete: 'taskRun.complete',
  pdf_inspect: 'pdf.inspect',
  pdf_fill_form: 'pdf.fill',
  pdf_merge: 'pdf.merge',
  pdf_split: 'pdf.split',
  pdf_extract_text: 'pdf.extract',
  library_search: 'library.search',
  library_get: 'library.get',
  library_save_artifact: 'library.import',
  library_link: 'library.link',
  sheet_inspect: 'sheet.inspect',
  sheet_query: 'sheet.query',
  sheet_save_result: 'sheet.saveResult',
  note_search: 'note.search',
  read_action_source: 'actionItems.readSource',
  propose_action_items: 'actionItems.propose',
  read_weekly_tasks: 'actionItems.weeklyTasks',
  schedule_create: 'schedule.propose',
  schedule_list: 'schedule.list',
  schedule_pause: 'schedule.setPaused',
  memory_search: 'memory.search',
  memory_propose: 'memory.propose',
  read_installed_plugin: 'plugin.readFile',
  load_agent_plugin: 'plugin.load',
  search_agent_plugin_local: 'plugin.searchLocal',
  read_learned_skill: 'skill.read',
  read_plugin_notes: 'plugin.readNotes',
  credential_save: 'secrets.requestCredential',
  list_external_mcp_tools: 'integration.listTools',
  call_external_mcp_tool: 'integration.call',
  web_fetch: 'web.fetch',
  weather_forecast: 'weather.forecast',
  'view.catalog': 'view.catalog',
  'view.get': 'view.get',
  'view.place': 'view.place',
  'view.update': 'view.update',
  'page.create': 'page.create', 'page.update': 'page.update', 'page.rename': 'page.rename',
  'page.undo': 'page.undo', 'page.preview': 'page.preview', 'page.pin': 'page.pin', 'page.list': 'page.list', 'page.manage': 'page.manage',
  'template.search': 'template.search', 'template.install': 'template.install',
  'collection.create': 'collection.create', 'collection.list': 'collection.list', 'collection.query': 'collection.query', 'collection.write': 'collection.write', 'widget.search': 'widget.search',
  'doc.list': 'doc.list', 'doc.create': 'doc.create', 'doc.open': 'doc.open', 'doc.read': 'doc.read',
  'doc.insert': 'doc.insert', 'doc.replace_section': 'doc.replace_section', 'doc.rewrite_selection': 'doc.rewrite_selection', 'doc.replace_text': 'doc.replace_text',
  'doc.format': 'doc.format', 'doc.undo': 'doc.undo',
  'doc.rename': 'doc.rename', 'doc.duplicate': 'doc.duplicate', 'doc.trash': 'doc.trash',
  'sheet.list': 'sheet.list', 'sheet.create': 'sheet.create', 'sheet.open': 'sheet.open', 'sheet.read_range': 'sheet.read_range',
  'sheet.set_range': 'sheet.set_range', 'sheet.add_rows': 'sheet.add_rows', 'sheet.add_sheet': 'sheet.add_sheet',
  'sheet.add_chart': 'sheet.add_chart', 'sheet.recalc': 'sheet.recalc', 'sheet.format': 'sheet.format', 'sheet.undo': 'sheet.undo',
  'sheet.rename': 'sheet.rename', 'sheet.duplicate': 'sheet.duplicate', 'sheet.trash': 'sheet.trash',
  'media.read': 'media.read', 'media.crop': 'media.crop', 'media.rotate': 'media.rotate', 'media.resize': 'media.resize',
  'media.convert': 'media.convert', 'media.rename': 'media.rename', 'media.tag': 'media.tag', 'media.undo': 'media.undo',
  workspace_select_section: 'navigation.selectSection',
  note_rename: 'note.rename',
  phone_save_attachment: 'phone.saveAttachment',
  message_send: 'messaging.send',
  message_status: 'messaging.receipt',
};

export const legacyAliases = {
  ...historicNames,
  list_pending_action_items: 'actionItems.pending', review_action_item: 'actionItems.decide',
  schedule_create: 'schedule.create',
  update_task: 'task.update', note_create: 'note.create',
  invoke_plugin_tool: 'plugin.callRead', control_plugin_tool: 'plugin.control',
  list_transcription_providers: 'library.transcriptionProviders', library_transcribe: 'library.transcribe',
  set_plugin_enabled: 'plugin.enable', note_append: 'note.append', save_plugin_notes: 'plugin.saveNotes', save_plugin_improvement: 'plugin.saveImprovement',
  list_task_types: 'task.types', list_tasks: 'task.list', read_task: 'task.get', create_task: 'task.create', update_task_step: 'task.setStep',
};
export const legacyKeywords = Object.fromEntries(Object.entries(historicNames).map(([old, id]) => [id, old.replaceAll('_', ' ')]));

const firstGuessFields = new Map([
  ['task.open', ['id', 'taskId', 'item']],
  ['deck.open', ['id', 'deckId', 'item']],
  ['pdf.open', ['id', 'fileId', 'pdfId', 'item']],
  ['files.open', ['key', 'item', 'fileKey', 'id']],
  ['schedule.create', ['text', 'message']],
  ['memory.search', ['query', 'text', 'q']],
]);

function normalizeFirstGuess(id: string, input: Record<string, unknown>) {
  const [field, ...aliases] = firstGuessFields.get(id) ?? [];
  if (!field || field in input) return input;
  const guessed = aliases.filter((name) => name in input);
  if (guessed.length !== 1) return input;
  const { [guessed[0]!]: value, ...rest } = input;
  if (typeof value !== 'string') return input;
  return { ...rest, [field]: id === 'pdf.open' ? value.replace(/^(?:LIB:|library:)/u, '') : value };
}

export function normalizeCommandInput(id: string, input: Record<string, unknown>, name = id) {
  if (name === 'schedule_pause' && !('paused' in input)) return { ...input, paused: true };
  if (id === 'memory.propose' && 'content' in input) {
    const { content, ...args } = input;
    if (!('text' in args) || args.text === content) return { ...args, text: content };
    throw new CommandRefusal('INPUT', 'Pass the memory text as text or content, or give both the same value.');
  }
  if (id === 'office.export' && input.format === 'markdown') return { ...input, format: 'md' };
  return normalizeFirstGuess(id, input);
}
