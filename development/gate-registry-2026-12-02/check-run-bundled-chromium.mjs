import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';
import { buildFile } from '../../evals/lib/fixture-files.mjs';

const base = 'http://localhost:5243';
const out = '/Users/la/Programming/DoItForMe-gate-registry/development/gate-registry-2026-12-02/check';
const button = (page, name) => page.getByRole('button', { name, exact: true });

async function seed(page) {
  const pdf = buildFile({ spec: { name: 'Sample signing agreement.pdf', pages: [
    ['Sample agreement', 'Payment terms'], ['Schedule of work'], ['Sample tenant', 'Signature: ____________________', 'Date: ____________________'],
  ] } });
  return page.evaluate(async (pdf) => {
    const { difm } = window;
    if (!difm) throw new Error('Local Do It For Me browser bridge is unavailable.');
    await difm.setup.complete();
    const chat = await difm.chat.history.create();
    for (let i = 0; i < 0; i++) {
      await difm.notes.mutate({ operation: 'create', title: `Planning note ${String(i + 1).padStart(3, '0')}`,
        body: 'Fictional planning details for this hand-check.', tags: [], links: [] });
    }
    const file = new File([Uint8Array.from(atob(pdf.b64), (char) => char.charCodeAt(0))], pdf.name, { type: pdf.type });
    const drop = await difm.library.drop({ files: [file] });
    if (drop.imported !== 1) throw new Error(JSON.stringify(drop));
    const item = (await difm.pdf.list({})).find(({ name }) => name === pdf.name);
    if (!item) throw new Error('The imported PDF did not appear in the PDF workspace.');
    return { chat: chat.id, pdf: item.id };
  }, pdf);
}

async function go(page, route) {
  await page.goto(`${base}/#/${route}`);
}

async function assistant(page, shot) {
  await go(page, 'tasks');
  await page.waitForTimeout(1500); while (await page.getByRole('alertdialog').count()) { await page.getByRole('alertdialog').getByRole('button', { name: 'Decline' }).click(); await page.waitForTimeout(500); }
  if (await button(page, 'Hide assistant').count()) await button(page, 'Hide assistant').click();
  const launch = button(page, 'Open assistant');
  await launch.click();
  await button(page, 'Hide assistant').click();
  await launch.focus();
  await page.keyboard.press('Alt+ArrowRight');
  await page.locator('.difm-page-frame[data-corner="bottom-right"]').waitFor();
  await page.keyboard.press('Alt+ArrowUp');
  await page.locator('.difm-page-frame[data-corner="top-right"]').waitFor();
  const from = await launch.boundingBox();
  const frame = await page.locator('.difm-page-frame').boundingBox();
  assert.ok(from && frame);
  await page.mouse.move(from.x + from.width / 2, from.y + from.height / 2);
  await page.mouse.down();
  await page.mouse.move(frame.x + 30, frame.y + frame.height - 30, { steps: 12 });
  await page.mouse.up();
  await page.locator('.difm-page-frame[data-corner="bottom-left"]').waitFor();
  await page.reload();
  await page.locator('.difm-page-frame[data-corner="bottom-left"]').waitFor();
  await launch.click();
  await button(page, 'Hide assistant').waitFor();
  await shot('assistant');
  await button(page, 'Hide assistant').click();
}

async function references(page, chat, shot) {
  await go(page, `chat?conversation=${chat}`);
  const open = async () => {
    await button(page, 'Add context').click();
    await page.getByRole('menuitem', { name: 'Choose chat references' }).click();
    return page.getByRole('dialog', { name: 'References for this chat' });
  };
  let dialog = await open();
  const search = dialog.getByRole('searchbox', { name: 'Search files and notes' });
  await search.fill('Planning note');
  await dialog.getByRole('checkbox', { name: /^Planning note/ }).first().waitFor();
  const count = await dialog.getByRole('checkbox', { name: /^Planning note/ }).count();
  assert.ok(count < 100, `Expected bounded results for 500 notes, found ${count}`);
  const heights = await dialog.locator('.difm-reference-choices label').evaluateAll((rows) => rows.map((row) => row.clientHeight));
  assert.ok(heights.length && Math.max(...heights) === Math.min(...heights), 'Reference rows must stay one line high');
  await shot('references');
  await search.fill('Planning note 500');
  await dialog.getByRole('checkbox', { name: /^Planning note 500/ }).first().check();
  await button(dialog, 'Save references').click();
  await dialog.waitFor({ state: 'hidden' });
  dialog = await open();
  await dialog.getByRole('checkbox', { name: /^Planning note 500/, checked: true }).first().waitFor();
  await button(dialog, 'Cancel').click();
}

async function office(page, shot) {
  await go(page, 'office-docs');
  await button(page, 'New document').click();
  const dialog = page.getByRole('dialog', { name: 'New document' });
  await dialog.getByRole('textbox', { name: 'Name' }).fill('Sample export memo');
  await button(dialog, 'Create').click();
  await button(page, 'Document files').click();
  await shot('office-export');
  const download = page.waitForEvent('download');
  await page.getByText('Export Markdown', { exact: true }).click();
  const file = await download;
  assert.equal(file.suggestedFilename(), 'Sample export memo.md');
  await readFile(await file.path());
}

async function signing(page, id, shot) {
  await go(page, `pdfs/${id}/sign`);
  const tools = page.getByRole('complementary', { name: 'Signing tools' });
  await tools.getByRole('tab', { name: 'Signers' }).click();
  await tools.getByRole('textbox', { name: 'Signer', exact: true }).fill('Sample Tenant');
  await button(tools, 'Set signer').click();
  await tools.getByRole('tab', { name: 'Sign', exact: true }).click();
  await button(tools, 'Adopt signature').click();
  let dialog = page.getByRole('dialog', { name: 'Adopt signature and initials' });
  await dialog.getByRole('textbox', { name: 'Full name' }).fill('Sample Tenant');
  await dialog.getByRole('textbox', { name: 'Initials' }).fill('ST');
  await button(dialog, 'Adopt').click();
  await button(tools, 'Forget saved signature').waitFor();
  await button(tools, 'Forget saved signature').click();
  await button(page.getByRole('dialog', { name: 'Forget saved signature' }), 'Cancel').click();
  await tools.getByRole('tab', { name: 'Fields' }).click();
  await button(tools, 'Sign here').click();
  await button(tools, 'Place in center').click();
  const move = button(page, 'Move Sign here');
  await move.waitFor();
  const position = await move.boundingBox();
  assert.ok(position);
  await page.mouse.move(position.x + position.width / 2, position.y + position.height / 2);
  await page.mouse.down();
  await page.mouse.move(position.x + position.width / 2 + 20, position.y + position.height / 2, { steps: 8 });
  await page.mouse.up();
  await tools.locator('.difm-sign-field-link').first().click();
  dialog = page.getByRole('dialog', { name: /Sign here.*Page/ });
  await dialog.getByRole('spinbutton', { name: 'Left (%)' }).fill('41');
  await shot('pdf-signing');
  await button(dialog, 'Save field').click();
  await dialog.waitFor({ state: 'hidden' });
  const { draft } = await page.evaluate((id) => window.difm.pdf.signing.state({ id }), id);
  assert.equal(draft.fields.find(({ kind }) => kind === 'signature').x, 0.41);
  await button(tools, 'Start signing').click();
  await page.getByRole('button', { name: 'Sign here for Sample Tenant, required' }).click();
  await button(page.getByRole('dialog'), 'Apply signature').click();
  await button(tools, 'Finish signing').click();
  dialog = page.getByRole('dialog', { name: 'Finish signing' });
  await button(dialog, 'Save signed copy').click();
  await page.getByText(/Signed copy saved to Library/).waitFor();
  const download = page.waitForEvent('download');
  await button(tools, 'Download signed copy').click();
  await page.getByRole('alertdialog').getByRole('button', { name: 'Approve' }).click();
  await page.waitForTimeout(3000); await page.screenshot({ path: out + '/signing-after-download.png' });
  assert.match((await download).suggestedFilename(), /\.pdf$/u);
}

const browser = await chromium.launch({executablePath: process.env.DIFM_CHROMIUM_PATH || process.env.HOME+'/Library/Caches/ms-playwright/chromium_headless_shell-1228/chrome-headless-shell-mac-x64/chrome-headless-shell'});
try {
  const page = await browser.newPage({ viewport: { width: 1280, height: 900 }, colorScheme: 'light' });
  await go(page, '');
  await page.waitForFunction(() => Boolean(window.difm));
  const fixture = await seed(page); await page.reload(); await page.waitForTimeout(1500);
  const variants = [['light', 1280], ['light', 1440], ['dark', 1280], ['dark', 1440]];
  for (const [theme, width] of variants) {
    await page.setViewportSize({ width, height: 900 });
    await page.emulateMedia({ colorScheme: theme }); await page.reload(); await page.waitForTimeout(1500);
    const shot = (surface) => page.screenshot({ path: `${out}/${surface}-${theme}-${width}.png` });
    await assistant(page, shot);
    await references(page, fixture.chat, shot);
    await office(page, shot);
    const pdf = await page.evaluate(async (name) => {
      const { bytes } = await window.difm.pdf.read({ id: name });
      const filename = `Sample agreement ${Date.now()}.pdf`;
      const result = await window.difm.library.drop({ files: [new File([bytes], filename, { type: 'application/pdf' })] });
      if (!result.imported) throw new Error('Could not seed a fresh signing draft.');
      return (await window.difm.pdf.list({})).find(({ name }) => name === filename).id;
    }, fixture.pdf);
    await signing(page, pdf, shot);
    console.log(`PASS ${theme} ${width}: assistant, references, Office export, PDF signing`);
  }
} finally {
  await browser.close();
}
