// Run against port 5241, with a fresh disposable DIFM_USER_DATA_DIR.
import assert from 'node:assert/strict';
import path from 'node:path';
import { chromium } from 'playwright-core';
import { resolveChromiumExecutable } from '../../evals/lib/browser.mjs';
import { buildFile } from '../../evals/lib/fixture-files.mjs';

const url = 'http://localhost:5241';
const browser = await chromium.launch({ executablePath: resolveChromiumExecutable() });
const screenshots = import.meta.dirname + '/check';
const done = (message) => console.log('PASS', message);

try {
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, acceptDownloads: true });
  page.setDefaultTimeout(20_000);
  page.on('pageerror', (error) => console.error('Renderer error:', error.message));
  await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 180_000 });
  await page.waitForFunction(() => Boolean(window.difm?.files), null, { timeout: 180_000 });
  const skip = page.getByRole('button', { name: /^(Skip( setup| for now)?|Set up later)$/i });
  await skip.first().click({ timeout: 4_000 }).catch(() => undefined);
  const files = (request) => page.evaluate((input) => window.difm.files.request(input), request);
  assert.equal((await files({ type: 'snapshot' })).items.length, 0, 'Use a fresh fake-data profile');
  const btn = (name) => page.getByRole('button', { name, exact: true });
  const tab = (name) => page.getByRole('tab', { name, exact: true });
  const tabbar = page.getByRole('tablist', { name: 'Folders workspace' });
  const rows = page.locator('.difm-folders-row');
  const row = (name) => rows.getByRole('button', { name, exact: true });
  const tree = page.getByRole('navigation', { name: 'Folder tree' });
  const openTree = (name) => tree.getByRole('button', { name, exact: true }).click();
  const create = async (name) => {
    await btn('New folder').click();
    await page.getByLabel('Folder name', { exact: true }).fill(name);
    await btn('Create folder').click();
    await row(name).waitFor();
    done('Create folder ' + name);
  };
  const panel = (name) => page.getByRole('complementary', { name, exact: true });
  const closePanel = () => btn('Close panel').click();

  await page.getByRole('link', { name: 'Folders', exact: true }).click();
  await page.getByRole('heading', { name: 'Folders', exact: true }).waitFor();
  await tab('Viewer').click();
  await page.getByText('Open an item from a folder, Library, or Media.').waitFor();
  await btn('Back to folder').click();
  await create('Projects');
  await create('Receipts');
  await create('Archive');
  await btn('Actions for Archive').click();
  await page.getByLabel('Label', { exact: true }).fill('records');
  await btn('Add label').click();
  await btn('Remove label records').waitFor();
  await btn('Remove label records').click();
  await btn('Remove label records').waitFor({ state: 'detached' });
  await tab('Actions').click();
  await page.getByLabel('Folder name', { exact: true }).fill('Archive 2026');
  await btn('Rename').click();
  await row('Archive 2026').waitFor();
  await btn('Move to Trash').click();
  await btn('Cancel').click();
  await btn('Confirm move to Trash').waitFor({ state: 'detached' });
  await btn('Move to Trash').click();
  await btn('Confirm move to Trash').click();
  await row('Archive 2026').waitFor({ state: 'detached' });
  done('Folder labels, rename, and cancel/confirm Trash');

  await btn('Actions for Receipts').click();
  await page.getByLabel('Label', { exact: true }).fill('taxes-2026');
  await btn('Add label').click();
  await btn('Remove label taxes-2026').waitFor();
  await closePanel();
  for (const column of ['Items', 'Labels', 'Updated', 'Name']) {
    await btn(column).click();
    await page.waitForFunction((text) => Array.from(document.querySelectorAll('.difm-folders-columns button'))
      .some((button) => button.textContent === text && button.getAttribute('aria-pressed') === 'true'), column);
  }
  await btn('Name').click();
  await page.waitForFunction(() => document.querySelector('.difm-folders-name')?.textContent === 'Receipts');
  await btn('Name').click();
  done('Sort by name, count, labels and updated; toggle direction');

  await row('Projects').click();
  await create('Design notes');
  await create('Move me');
  await btn('Actions for Move me').click();
  await tab('Actions').click();
  await page.getByLabel('Destination folder').selectOption({ label: 'Receipts' });
  await btn('Move').click();
  await row('Move me').waitFor({ state: 'detached' });
  await row('Design notes').dragTo(tree.getByRole('button', { name: 'Receipts', exact: true }));
  await row('Design notes').waitFor({ state: 'detached' });
  await openTree('Receipts');
  await row('Design notes').waitFor();
  await row('Move me').waitFor();
  await row('Design notes').click();
  await page.getByRole('navigation', { name: 'Folder path' }).getByRole('button', { name: 'Receipts', exact: true }).click();
  done('Nested folder navigation, move by dropdown, drag folder to tree and breadcrumbs');

  const snapshot = await files({ type: 'snapshot' });
  const receipts = snapshot.folders.find(({ name }) => name === 'Receipts').id;
  const projects = snapshot.folders.find(({ name }) => name === 'Projects').id;
  const fixtureDir = path.resolve(import.meta.dirname, '../../evals/fixtures');
  const specs = [
    { name: 'Apartment Lease.pdf', lines: ['Sample apartment lease', 'Tenant copy'] },
    { name: 'Studio notes.txt', text: 'Studio notes from Denver' },
    { name: 'Loose receipt.txt', text: 'Only visible in Library or in the picker' },
    { name: 'Cover.png', size: 180, color: [54, 100, 140] },
    { name: 'Pink unicorns.mp4', path: 'pink-unicorns.mp4' },
    { name: 'Planning.docx', paragraphs: [{ heading: 'Planning document' }, 'Milestones'] },
    { name: 'Budget.csv', rows: [['Month', 'Amount'], ['January', 70]] },
    { name: 'Payload.bin', text: '\x00\x01\xff' },
  ];
  const fixtures = specs.map((spec) => buildFile({ spec, fixturesDir: fixtureDir }));
  const seed = (entries, folderId) => page.evaluate(async ({ entries, folderId }) => {
    const files = entries.map(({ name, b64, type }) => new File([Uint8Array.from(atob(b64), (ch) => ch.charCodeAt(0))], name, { type }));
    return folderId ? window.difm.files.drop({ files, folderId }) : window.difm.library.drop({ files });
  }, { entries, folderId });
  assert.equal((await seed(fixtures)).failed.length, 0);
  const deck = await page.evaluate(() => window.difm.decks.request({ type: 'create', title: 'Presentation outline' }));
  await files({ type: 'item-add', folderId: projects, keys: ['deck:' + deck.id] });
  await page.goto(url + '/#/files?all=1');
  await page.getByRole('heading', { name: 'Folders', exact: true }).waitFor();
  await row('Receipts').waitFor();
  await row('Loose receipt.txt').waitFor({ state: 'hidden' });
  assert.equal(await tabbar.getByRole('tab').count(), 2);
  done('Legacy root alias and folder-only root');

  await row('Receipts').click();
  await btn('Add from Library/Media').click();
  const picker = panel('Add from Library/Media');
  await picker.waitFor();
  await picker.getByRole('tab', { name: 'Media', exact: true }).click();
  await picker.getByRole('checkbox', { name: 'Cover.png', exact: true }).check();
  await picker.getByRole('checkbox', { name: 'Pink unicorns.mp4', exact: true }).check();
  await btn('Add 2 selected').click();
  await row('Cover.png').waitFor();
  await picker.getByRole('tab', { name: 'Library', exact: true }).click();
  const pickerSearch = picker.getByRole('searchbox', { name: 'Search available items' });
  for (const name of ['Apartment Lease.pdf', 'Studio notes.txt', 'Budget.csv', 'Planning.docx', 'Payload.bin']) {
    await pickerSearch.fill(name);
    await picker.getByRole('checkbox', { name, exact: true }).check();
  }
  await btn('Add 5 selected').click();
  await row('Apartment Lease.pdf').waitFor();
  await closePanel();
  const chooser = page.waitForEvent('filechooser');
  await btn('Upload files').click();
  await (await chooser).setFiles({ name: 'Uploaded invoice.txt', mimeType: 'text/plain', buffer: Buffer.from('Upload input sample') });
  await row('Uploaded invoice.txt').waitFor();
  const dropped = await page.evaluateHandle(() => {
    const data = new DataTransfer();
    data.items.add(new File(['File dropped onto Receipts'], 'Dropped statement.txt', { type: 'text/plain' }));
    return data;
  });
  const current = page.locator('.difm-folders-main');
  await current.dispatchEvent('dragover', { dataTransfer: dropped });
  await current.dispatchEvent('drop', { dataTransfer: dropped });
  await row('Dropped statement.txt').waitFor();
  await dropped.dispose();
  done('Library and Media picker, multi-select, picker search, Upload, operating-system-style drop');

  await btn('Actions for Studio notes.txt').click();
  await page.getByLabel('Label', { exact: true }).fill('taxes-2026');
  await btn('Add label').click();
  await btn('Remove label taxes-2026').waitFor();
  await closePanel();
  const filter = page.getByRole('combobox', { name: 'Filter by label' });
  await filter.selectOption('taxes-2026');
  await row('Apartment Lease.pdf').waitFor({ state: 'detached' });
  await row('Studio notes.txt').waitFor();
  await filter.selectOption('');
  await row('Apartment Lease.pdf').waitFor();
  await row('Studio notes.txt').dragTo(tree.getByRole('button', { name: 'Projects', exact: true }));
  await row('Studio notes.txt').waitFor({ state: 'detached' });
  await openTree('Projects');
  await row('Studio notes.txt').waitFor();
  await btn('Actions for Studio notes.txt').click();
  await tab('Actions').click();
  await btn('Remove from folder').click();
  await row('Studio notes.txt').waitFor({ state: 'detached' });
  assert((await files({ type: 'snapshot' })).items.some(({ name, folderId }) => name === 'Studio notes.txt' && !folderId));
  done('Item label, folder label filter, drag an item between folders, remove reference and keep original');

  await row('Presentation outline').click();
  await page.locator('.difm-slides-editor').waitFor();
  await btn('Back to folder').click();
  await openTree('Receipts');
  await row('Apartment Lease.pdf').click();
  await page.locator('.difm-file-viewer-content[data-type="pdf"] canvas').first().waitFor();
  assert.equal(await tabbar.getByRole('tab').count(), 2);
  await btn('File details').click();
  await tab('Labels').click();
  await page.getByLabel('Label', { exact: true }).fill('lease');
  await btn('Add label').click();
  await btn('Remove label lease').waitFor();
  await btn('Remove label lease').click();
  await btn('Remove label lease').waitFor({ state: 'detached' });
  await tab('Actions').click();
  await tab('Details').click();
  await btn('File details').click();
  const composer = page.locator('.difm-main textarea').filter({ visible: true }).last();
  await composer.fill('Open the lease');
  await composer.clear();
  await btn('Back to folder').click();
  await page.getByRole('heading', { name: 'Receipts', exact: true }).waitFor();
  await composer.fill('What is in my Receipts folder?');
  await composer.clear();
  await tab('Viewer').click();
  await page.getByRole('heading', { name: 'Apartment Lease.pdf', exact: true }).waitFor();
  await tabbar.getByRole('tab', { name: 'Folders', exact: true }).click();
  done('Deck and PDF Viewer; Viewer details, labels, and actions tabs; back button and two workspace tabs; assistant composer in both tabs');

  for (const [name, preview, target] of [
    ['Cover.png', 'image', 'img'], ['Pink unicorns.mp4', 'video', 'video'], ['Budget.csv', 'sheet', '.difm-embedded-editor'],
    ['Planning.docx', 'document', '.difm-embedded-editor'], ['Dropped statement.txt', 'text', 'pre'],
    ['Payload.bin', 'none', 'button'],
  ]) {
    await row(name).click();
    await page.locator(`.difm-file-viewer-content[data-type="${preview}"] ${target}`).first().waitFor();
    if (preview === 'none') {
      await btn('Download file').click();
      await btn('Decline').click();
      await btn('Download file').click();
      const download = page.waitForEvent('download');
      await btn('Download').click();
      assert.equal((await download).suggestedFilename(), name);
    }
    await btn('Back to folder').click();
  }
  done('Image, video, Sheets, Docs, text and download fallback');

  const bulk = Array.from({ length: 520 }, (_, index) => {
    const n = String(index + 1).padStart(3, '0');
    return buildFile({ spec: { name: `Receipt ${n} - December supply order.txt`,
      text: index === 519 ? 'Lighthouse reimbursement reference' : `Synthetic document for vendor order ${n}.` } });
  });
  for (let offset = 0; offset < bulk.length; offset += 20) assert.equal((await seed(bulk.slice(offset, offset + 20), receipts)).failed.length, 0);
  await page.getByText('530 items', { exact: true }).waitFor({ timeout: 30_000 });
  const list = page.locator('.difm-folders-list .difm-folders-scroll');
  const dimensions = await rows.evaluateAll((nodes) => nodes.map((node) => node.getBoundingClientRect().height));
  assert(dimensions.length > 1 && dimensions.length < 55 && dimensions.every((height) => height === 40), JSON.stringify(dimensions));
  await rows.locator('.difm-folders-name').first().focus();
  await page.keyboard.press('End');
  await page.waitForFunction(() => document.activeElement?.textContent === 'Uploaded invoice.txt');
  await page.keyboard.press('Home');
  await row('Apartment Lease.pdf').waitFor();
  await list.evaluate((el) => { el.scrollTop = 0; });
  const search = page.getByRole('searchbox', { name: 'Search folders and items' });
  await search.fill('lighthouse reimbursement');
  await row('Receipt 520 - December supply order.txt').waitFor({ timeout: 45_000 });
  await row('Apartment Lease.pdf').waitFor({ state: 'detached' });
  await search.clear();
  await row('Apartment Lease.pdf').waitFor();
  await btn('Search all folders').click();
  await search.fill('Presentation outline');
  await rows.locator('.difm-folders-name').filter({ hasText: 'Presentation outline' }).waitFor();
  await search.clear();
  await btn('Search all folders').click();
  done(`Scale: 530 entries, ${dimensions.length} mounted at 40 px, keyboard to end and back, deep content search and global scope`);

  await page.goto(url + '/#/files?folder=' + receipts);
  await page.getByRole('heading', { name: 'Receipts', exact: true }).waitFor();
  for (const width of [1280, 1440]) {
    for (const theme of ['light', 'dark']) {
      await page.setViewportSize({ width, height: 900 });
      await page.evaluate((theme) => window.difm.appData.saveDisplay({ locale: 'en', theme }), theme);
      await page.locator(`[data-theme="${theme}"]`).first().waitFor();
      await openTree('Folders');
      await row('Receipts').waitFor();
      await page.screenshot({ path: path.join(screenshots, `root-${theme}-${width}.png`) });
      await row('Receipts').click();
      await row('Apartment Lease.pdf').waitFor();
      await page.screenshot({ path: path.join(screenshots, `folder-${theme}-${width}.png`) });
      await btn('Add from Library/Media').click();
      await picker.waitFor();
      await page.screenshot({ path: path.join(screenshots, `picker-${theme}-${width}.png`) });
      await closePanel();
      await row('Apartment Lease.pdf').click();
      await page.locator('.difm-file-viewer-content[data-type="pdf"] canvas').first().waitFor();
      await page.screenshot({ path: path.join(screenshots, `viewer-${theme}-${width}.png`) });
      await btn('Back to folder').click();
    }
  }
  await page.evaluate(() => window.difm.appData.saveDisplay({ locale: 'es', theme: 'light' }));
  await page.locator('html[lang="es"]').waitFor();
  await page.getByRole('tab', { name: 'Carpetas', exact: true }).waitFor();
  await page.getByRole('button', { name: 'Nueva carpeta', exact: true }).waitFor();
  done('Spanish workspace and icon labels; screenshots in both themes and viewport widths');
} finally {
  await browser.close();
}
