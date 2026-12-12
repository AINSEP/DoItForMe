import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { DEMO_CASE_COUNT } from '../../evals/lib/demo-metadata.mjs';

// Actions are ANDed per case. Multiple IDs in an action are alternatives, not extra claims.
// Human steps (consent, typing a mark, sharing a tab) are intentionally not asserted as tools.
const flows = {
  calendar: { create: ['calendar.create'], move: ['calendar.update'], trash: ['calendar.delete'], read: ['calendar.read'] },
  docs: { create: ['doc.create'], open: ['doc.open', 'navigation.open'], export: ['doc.export'] },
  'docs-pending-decline': { read: ['doc.read'], 'guarded export': ['doc.export'] },
  slides: { reorder: ['deck.move_slide', 'deck.move_to'], export: ['deck.export'] },
  sheet: { 'read range': ['sheet.read_range'], 'edit exact range': ['sheet.set_range'] },
  signing: { 'locate signature line': ['pdf.find_text'], 'place field': ['pdf.add_field', 'pdf.add_fields'],
    'handoff to signer': ['pdf.start_signing'], 'review signed copy': ['pdf.finish_signing'] },
  inbox: { 'find proposal': ['actionItems.pending', 'actionItems.list'], 'read source': ['actionItems.readSource', 'actionItems.inspect'],
    'review exact proposal': ['actionItems.decide'] },
  todo: { create: ['task.create'], update: ['task.update'], open: ['task.open', 'navigation.open'] },
  'todo-ambiguous': { 'clarify or create': ['assistant_ask_choice', 'task.create'] },
  files: { find: ['files.search', 'files.locate'], move: ['files.move'], rename: ['files.rename'], open: ['files.open'] },
  stickies: { create: ['stickies.create'], pin: ['stickies.pin'], convert: ['stickies.to_todo'] },
  'reminder-accept': { schedule: ['schedule.create'], 'read delivery': ['schedule.history', 'schedule.openRun'] },
  'reminder-decline': { 'review schedule': ['schedule.create'] },
  'reminder-retry': { schedule: ['schedule.create'], 'read delivery': ['schedule.history', 'schedule.openRun'], retry: ['notification.retry'] },
  'memory-accept': { propose: ['memory.propose'], recall: ['memory.search'] },
  'memory-reject': { propose: ['memory.propose'], 'check accepted memory': ['memory.search'] },
  plate: { 'read dashboard': ['dashboard.get'], 'read agenda': ['calendar.today', 'calendar.read'], 'save agenda': ['doc.create'] },
  'chrome-share': { 'detect companion': ['browser.ainsep_status'], 'list shared tabs': ['mcp__ainsep-browser__browser_list_tabs'],
    'inspect shared tab': ['mcp__ainsep-browser__browser_snapshot', 'tab.snapshot'] },
  'chrome-cancel': { 'detect companion': ['browser.ainsep_status'] },
};

export function demoClaims(directory) {
  const cases = readdirSync(directory).filter((file) => /^demo-script-.*\.json$/u.test(file)).sort()
    .flatMap((file) => JSON.parse(readFileSync(join(directory, file), 'utf8')).cases);
  assert.equal(cases.length, DEMO_CASE_COUNT, `Expected the ${DEMO_CASE_COUNT} demo-script flows`);
  assert.equal(new Set(cases.map(({ id }) => id)).size, cases.length, 'Duplicate demo case ID');
  const used = new Set();
  const claims = cases.flatMap(({ id }) => {
    const key = id.replace(/^demo-script-/u, '').replace(/-(main|dock)$/u, '').replace(/^signing-cancel$/u, 'signing').replace(/^inbox-decline$/u, 'inbox');
    assert(Object.hasOwn(flows, key), 'Unmapped demo flow: ' + id);
    used.add(key);
    return Object.entries(flows[key]).map(([action, tools]) => ({ surface: id, action, tools }));
  });
  assert.equal(used.size, Object.keys(flows).length, 'Stale demo capability claim');
  return claims;
}

// Fixture bridge calls and saved-view queries have separate namespaces. Only
// compare scenario tool claims and first-call targets with the live inventory.
export function unknownScenarioTools(cases, catalog) {
  const known = new Set(catalog.map(({ name }) => name));
  return cases.flatMap(({ id, toolCoverage = [], command }) =>
    [...toolCoverage, ...(command ? [command] : [])].filter((name) => !known.has(name)).map((name) => ({ id, name })));
}

export function checkScenarioTools(directory, catalog) {
  const cases = readdirSync(directory).filter((file) => file.endsWith('.json'))
    .flatMap((file) => JSON.parse(readFileSync(join(directory, file), 'utf8')).cases);
  assert.deepEqual(unknownScenarioTools(cases, catalog), [], 'Unknown scenario command IDs');
}
