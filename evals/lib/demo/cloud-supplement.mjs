// Independent UI evidence after a scenario assertion fails. These checks never
// change the result of the authored flow or supply a missing assistant approval.
import assert from 'node:assert/strict';
import path from 'node:path';
import { readFile } from 'node:fs/promises';
import { query } from '../db.mjs';
import { bridge, goto } from '../drive.mjs';
import { checkDocExports, checkXlsx, documentSections, libraryBlob } from './artifacts.mjs';
import { reminderCheckpoint, waitForEvidence } from './reminders.mjs';
import { due, id } from './seed.mjs';
import { routeParams } from './local-calendar.mjs';

const button = (page, name) => page.getByRole('button', { name, exact: true });
const call = (page, call, input) => bridge({ page, call, input, confirmDialogs: false });

export async function captureReminderControls({ c, page, dataDir, clock }) {
  await goto({ page, route: 'schedules' });
  const q = (sql, ...params) => query({ dataDir, sql, params });
  const check = reminderCheckpoint({ c, dataDir, page, clock, q });
  const text = 'Bring the demo adapter';
  if (!c.id.endsWith('-decline')) {
    // A separate user fixture registration, with no assistant approval claim.
    await call(page, 'schedules.request', { action: 'save', input: {
      name: text, timing: { kind: 'once', at: due }, timezone: c.clock.timeZone, enabled: true, catchUp: true,
      job: { kind: 'model-free', handler: 'reminder', input: { text } }, delivery: { kind: 'desktop' },
      limits: { timeMs: 30_000, tokens: 0, costMicros: 0 },
    } });
  }
  const initial = await check.advance();
  if (initial.run) {
    await goto({ page, route: 'schedules?run=' + initial.run.sequence });
    if (c.id.endsWith('-retry')) await button(page, 'Retry delivery').click({ timeout: 10_000 });
  }
  const final = await check.final();
  return { id: 'supplemental:user-schedule-history-and-delivery', status: 'verified',
    detail: { initial, final, via: 'user-created fixture and exact History run, not an assistant action' } };
}

export async function captureWorkbookControls({ page, dataDir }) {
  const workbook = id(23, 1);
  const current = () => page.evaluate(async () => (await import('/shared/assistant-selection.ts')).readAssistantObject());
  await goto({ page, route: 'office-sheets?id=' + workbook });
  const expenses = page.getByText('Expenses', { exact: true }).first();
  await expenses.click({ timeout: 25_000 });
  // The spreadsheet grid is a canvas. The published selection verifies each key
  // went to that canvas and never edits the contents.
  const selection = await waitForEvidence(async () => {
    const object = await current();
    return object?.sheet === 'Expenses' && object.range && object;
  }, 'the mounted Expenses tab');
  if (selection.range !== 'B6') {
    assert.equal(selection.range, 'A1');
    await page.keyboard.press('ArrowRight');
    for (let index = 0; index < 5; index++) await page.keyboard.press('ArrowDown');
  }
  const selected = await waitForEvidence(async () => {
    const object = await current();
    return object?.sheet === 'Expenses' && object.range === 'B6' && object;
  }, 'the user-selected rendered Expenses!B6');
  assert.equal(selected.id, workbook);
  await page.reload({ waitUntil: 'domcontentloaded' });
  assert.equal(routeParams(page, dataDir).get('id'), workbook);
  await button(page, 'Export workbook').click({ timeout: 25_000 });
  const [download] = await Promise.all([page.waitForEvent('download'), button(page, 'Export XLSX').click()]);
  const file = path.join(dataDir, 'eval-supplement-Demo-budget.xlsx');
  await download.saveAs(file);
  assert.match(download.suggestedFilename(), /^Demo budget\.xlsx$/iu);
  return { id: 'supplemental:user-selected-and-exported-xlsx', status: 'verified',
    detail: { selected, ...checkXlsx(await readFile(file)), via: 'user controls after recording the assistant selection failure' } };
}

export async function captureDocArtifacts({ page, dataDir }) {
  const q = (sql, ...params) => query({ dataDir, sql, params });
  const blob = async (name) => {
    const rows = q('SELECT id,name,sha256 FROM library_items WHERE name=?', name);
    assert.equal(rows.length, 1);
    return { ...rows[0], bytes: await libraryBlob(dataDir, rows[0]) };
  };
  const docs = q(`SELECT e.content,e.revision,e.pending FROM office_items o JOIN embedded_editors e ON e.key=o.resource
    WHERE o.title='Demo handoff' AND o.trashed=0 AND o.kind='Document'`);
  assert.equal(docs.length, 1);
  const [doc] = docs;
  assert.equal(doc.pending, 0);
  const [pdf, docx] = await Promise.all([blob('Demo handoff.pdf'), blob('Demo handoff.docx')]);
  const sections = documentSections(JSON.parse(doc.content).html);
  await checkDocExports({ pdf: pdf.bytes, docx: docx.bytes, sections });
  await goto({ page, route: 'pdfs/' + pdf.id });
  await page.getByText('Demo handoff.pdf', { exact: true }).first().waitFor({ state: 'visible', timeout: 18_000 });
  return { id: 'supplemental:user-reopened-exports', status: 'verified',
    detail: { revision: doc.revision, sections, pdf: pdf.sha256, docx: docx.sha256, via: 'parsed exports and reopened PDF via the user route' } };
}
