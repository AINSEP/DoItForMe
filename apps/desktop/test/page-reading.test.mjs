import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { chromium } from 'playwright-core';
import test from 'node:test';
import { runInContext } from 'node:vm';
import { JSDOM } from 'jsdom';
import { sensitivity, webUrl } from '../../../plugins/agent/browser-tab/protocol.mjs';

function page(t, html) {
  const dom = new JSDOM(html, { runScripts: 'outside-only', url: 'https://example.test/list?sort=name' });
  t.after(() => dom.window.close());
  const context = dom.getInternalVMContext();
  Object.assign(context, { sensitivity, webUrl });
  context.Element.prototype.checkVisibility = function visible() { return !this.hidden; };
  for (const name of ['login-document.js', 'document-policy.js']) {
    const url = new URL('../../../plugins/agent/browser-tab/' + name, import.meta.url);
    runInContext(readFileSync(url, 'utf8'), context, { filename: url.href });
  }
  const policy = context.createDocumentPolicy({ ignoredElement: () => null });
  const perform = (command, input = {}) => policy.perform(command, input, policy.inspect(command, input));
  return { document: dom.window.document, policy, perform, snapshot: () => perform('tab.snapshot') };
}

test('a snapshot includes visible labels and alerts and omits field contents and hidden text', (t) => {
  const { snapshot } = page(t, '<label>Title<input value="draft"></label><p hidden>hidden text</p><p role="alert">Ready</p>');
  const state = snapshot();
  assert.equal(state.controls[0].name, 'Title');
  assert.equal(state.alerts[0], 'Ready');
  assert.equal(state.url, 'https://example.test/list');
  assert.doesNotMatch(JSON.stringify(state), /draft|hidden text/u);
});

test('an invalid calendar date preserves the previous value and a valid leap date can be staged', (t) => {
  const { document, snapshot, perform } = page(t, '<input type="date" value="2025-01-01">');
  const { ref } = snapshot().controls[0];
  const fill = (text) => perform('tab.fill', { ref, text });
  assert.equal(fill('2025-02-29').status, 'invalid_value');
  assert.equal(document.querySelector('input').value, '2025-01-01');
  assert.equal(fill('2024-02-29').status, 'staged');
  assert.equal(document.querySelector('input').value, '2024-02-29');
});

// jsdom caches selectedOptions across selectedIndex changes. Check this interaction in Chromium.
test('a repeated dropdown label requires clarification and a unique selection is reflected in the next snapshot', async (t) => {
  const tab = await browserPage(t, '<select><option>A</option><option>A</option><option>B</option></select>');
  const result = await tab.evaluate(() => {
    const policy = window.createDocumentPolicy({ ignoredElement: () => null });
    const snapshot = () => policy.perform('tab.snapshot', {}, policy.inspect('tab.snapshot', {}));
    const { ref } = snapshot().controls[0];
    const ambiguous = policy.inspect('tab.select', { ref, label: 'A' });
    const input = { ref, label: 'B' };
    policy.perform('tab.select', input, policy.inspect('tab.select', input));
    const selected = snapshot().controls[0].selected;
    policy.clear();
    return { ambiguous, selected, stale: policy.inspect('tab.select', input) };
  });
  assert.deepEqual(result, { ambiguous: null, selected: 'B', stale: null });
});

test('reading a long table reports truncation and omits hidden rows', (t) => {
  const rows = Array.from({ length: 31 }, (_, i) => '<tr><td>' + i + '</td></tr>').join('');
  const { snapshot, perform } = page(t, '<table><tr hidden><td>Hidden</td></tr>' + rows + '</table>');
  const table = perform('tab.extract_table', { ref: snapshot().controls[0].ref });
  assert.equal(table.truncated, true);
  assert.equal(table.rows.length, 30);
  assert.equal(table.rows[0][0], '0');
  assert.equal(table.rows[29][0], '29');
});

async function browserPage(t, html) {
  const browser = await chromium.launch({ args: ['--mute-audio'] });
  t.after(() => browser.close());
  const tab = await browser.newPage();
  await tab.route('https://example.test/**', (route) => route.fulfill({ contentType: 'text/html', body: html }));
  await tab.goto('https://example.test/list');
  const base = new URL('../../../plugins/agent/browser-tab/', import.meta.url);
  const protocol = readFileSync(new URL('protocol.mjs', base)).toString('base64');
  await tab.evaluate(async (url) => { Object.assign(window, await import(url)); }, 'data:text/javascript;base64,' + protocol);
  for (const name of ['login-document.js', 'document-policy.js']) {
    await tab.addScriptTag({ content: readFileSync(new URL(name, base), 'utf8') });
  }
  return tab;
}

test('the sharing banner pauses page reading, resumes on request and disappears when the person stops sharing', async (t) => {
  const tab = await browserPage(t, '<h1>Weekend plans</h1>');
  await tab.evaluate(() => {
    (window.chrome ??= {}).runtime = { id: 'fixture', onMessage: { addListener(handler) {
      window.documentRequest = (input) => new Promise((resolve) => handler({
        channel: 'difm-tab-document', grant: 'fixture', ...input,
      }, { id: 'fixture' }, resolve));
    } } };
  });
  const url = new URL('../../chrome-extension/content.js', import.meta.url);
  await tab.addScriptTag({ content: readFileSync(url, 'utf8') });
  const request = (input) => tab.evaluate((message) => window.documentRequest(message), input);
  const read = { method: 'probe', command: 'tab.snapshot', input: {} };
  assert.equal((await request({ method: 'activate', origin: 'https://example.test' })).status, 'ok');
  assert.equal(await tab.locator(':popover-open').count(), 1);
  await request({ method: 'pause', reason: 'submit' });
  assert.equal((await request(read)).status, 'unavailable');
  await request({ method: 'resume' });
  const { ticket } = await request(read);
  const response = await request({ method: 'apply', ticket });
  assert.equal(response.result.text, 'Weekend plans');
  await request({ method: 'stop' });
  assert.equal(await tab.locator(':popover-open').count(), 0);
  assert.equal((await request(read)).status, 'unavailable');
});
