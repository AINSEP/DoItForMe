import assert from 'node:assert/strict';
import test from 'node:test';
import { browserAccessPolicy } from '../../../../../plugins/agent/ainsep/browser-access.mts';

for (const run of ['scheduled job', 'task']) {
  test(run + ' in read-only mode can read its own tab but cannot click', () => {
    const browser = browserAccessPolicy('read-only');
    assert.equal(browser.allows('browser_open', { url: 'https://example.com/' }), true);
    browser.succeeded('browser_open', {}, { tabId: 7, opened: true, shared: true });
    assert.equal(browser.allows('browser_snapshot', { tabId: 7 }), true);
    assert.equal(browser.allows('browser_page_text', { tabId: 7 }), true);
    assert.equal(browser.allows('browser_list_tabs', {}), true);
    assert.equal(browser.allows('browser_click', { tabId: 7, ref: 'e1' }), false);
    assert.equal(browser.allows('browser_type', { tabId: 7, ref: 'e2', text: 'no' }), false);
    assert.equal(browser.allows('browser_download', { tabId: 7, url: 'https://example.com/file' }), false);
    assert.equal(browser.allows('browser_snapshot', { tabId: 8 }), false);
    assert.equal(browser.allows('browser_tab', { action: 'close', tabId: 8 }), false);
    assert.equal(browser.allows('browser_tab', { action: 'focus', tabId: 7 }), false);
    assert.equal(browser.allows('browser_tab', { action: 'close', tabId: 7 }), true);
    browser.succeeded('browser_tab', { action: 'close', tabId: 7 }, { disposed: true });
    assert.equal(browser.allows('browser_snapshot', { tabId: 7 }), false);
  });

  test(run + ' in full mode allows click but not unchecked script execution', () => {
    const browser = browserAccessPolicy('full');
    browser.succeeded('browser_open', {}, { tabId: 7, opened: true, shared: true });
    browser.succeeded('browser_snapshot', { tabId: 7 }, { frames: [{ elements: [
      { ref: 'e1', label: 'Next' }, { ref: 'e2', label: 'Pay now' }, { ref: 'e3', label: 'Sign in' }, { ref: 'e4', type: 'password' },
    ] }] });
    assert.equal(browser.allows('browser_click', { tabId: 7, ref: 'e1' }), true);
    assert.equal(browser.allows('browser_press', { tabId: 7, ref: 'e1', key: 'Enter' }), true);
    assert.equal(browser.allows('browser_click', { tabId: 7, ref: 'e2' }), false);
    assert.equal(browser.allows('browser_click', { tabId: 7, ref: 'e3' }), false);
    assert.equal(browser.allows('browser_type', { tabId: 7, ref: 'e4' }), false);
    assert.equal(browser.allows('browser_fill_form', { tabId: 7, fields: [{ ref: 'e4' }] }), false);
    assert.equal(browser.allows('browser_click', { tabId: 7, selector: 'button' }), false);
    assert.equal(browser.allows('browser_evaluate', { tabId: 7 }), false);
  });
}

test('changing profiles discards read-only tab ownership and None denies everything', () => {
  const browser = browserAccessPolicy('read-only');
  browser.succeeded('browser_open', {}, { tabId: 7, opened: true, shared: true });
  browser.succeeded('switch_browser', {}, { browser: 'chrome', profile: 'work' });
  assert.equal(browser.allows('browser_tab', { action: 'close', tabId: 7 }), false);
  assert.equal(browserAccessPolicy('none').allows('browser_list_tabs', {}), false);
});

const tabId = 7;
const ref = '00000000-0000-4000-8000-000000000001:1';
const sources = [
  ['browser_snapshot', (label: string) => ({ frames: [{ elements: [{ ref, label }] }] })],
  ['browser_find', (label: string) => ({ tabId, matches: [{ ref, label }], best: { ref, label } })],
  ['browser_element', (label: string) => ({ tabId, element: { label } })],
  ['browser_read_page', (name: string) => ({ tabId, nodeCount: 1, tree: [{ ref, name, role: 'button' }], frames: [], frameId: 0 })],
  ['browser_read_page', (name: string) => ({
    tabId, tree: [{ name: 'Intro', role: 'text' }],
    frames: [{ tree: [{ role: 'group', children: [{ ref, name, role: 'button' }] }] }],
  })],
  ['browser_wait', (label: string) => ({ tabId, conditionMet: true, until: 'visible', ref, label })],
  ['browser_type', (label: string) => ({ tabId, changes: { controls: [{ ref, label, role: 'button' }] } })],
] as const;

const targets = [
  ['Delete draft', 'Delete'],
  ['Pay invoice', 'Spend money'],
  ['Send message', 'Send or publish'],
  ['Learn more', undefined],
] as const;

for (const [index, [name, result]] of sources.entries()) {
  for (const [target, action] of targets) {
    test(name + ' reply ' + index + ' records ' + target + ' for the next click', () => {
      for (const batched of [false, true]) {
        const browser = browserAccessPolicy();
        const input = { tabId, ...(name === 'browser_element' && { ref }) };
        const click = { tabId, ref };
        const steps = [{ name, arguments: input }];
        if (batched) browser.succeeded('browser_batch', { steps }, { complete: true, entries: [{ name, result: result(target) }] });
        else browser.succeeded(name, input, result(target));

        const expected = action ? { target, action } : undefined;
        assert.deepEqual(browser.approvalTarget('browser_click', click), expected);
        assert.deepEqual(browser.approvalTarget('browser_batch', { steps: [...steps, { name: 'browser_click', arguments: click }] }), expected);
        assert.equal(browser.approvalTarget('browser_click', { tabId: 8, ref }), undefined);
        browser.succeeded('browser_navigate', { tabId }, { tabId, dispatched: true });
        assert.equal(browser.approvalTarget('browser_click', click), undefined);
      }
    });
  }
}

test('a page cursor adds refs and batch navigation forgets earlier refs in step order', () => {
  const browser = browserAccessPolicy();
  const nextRef = ref.replace(':1', ':2');
  const read = { name: 'browser_read_page', arguments: { tabId } };
  const navigate = { name: 'browser_navigate', arguments: { tabId } };
  browser.succeeded(read.name, read.arguments, { tabId, tree: [{ ref, name: 'Delete draft' }] });
  const next = { tabId, tree: [{ ref: nextRef, name: 'Send message' }] };
  browser.succeeded(read.name, { tabId, cursor: 'next' }, next);
  assert.equal(browser.approvalTarget('browser_click', { tabId, ref })?.target, 'Delete draft');
  assert.equal(browser.approvalTarget('browser_click', { tabId, ref: nextRef })?.target, 'Send message');
  browser.succeeded('browser_batch', { steps: [navigate, read] }, {
    complete: true, entries: [{ name: navigate.name, result: { dispatched: true } }, { name: read.name, result: next }],
  });
  assert.equal(browser.approvalTarget('browser_click', { tabId, ref }), undefined);
  assert.equal(browser.approvalTarget('browser_click', { tabId, ref: nextRef })?.target, 'Send message');
});

const fileId = '00000000-0000-4000-8000-000000000002';
const artifactInput = { action: 'read', fileId };
const artifactContents = JSON.stringify({ tabId, tree: [{ ref, name: 'Send message', role: 'button' }] });
const fileReceipt = {
  omitted: true, file: { fileId, filename: 'browser_read_page-1.json', complete: true,
    mimeType: 'application/json', bytes: Buffer.byteLength(artifactContents) },
};

function readArtifact(browser: ReturnType<typeof browserAccessPolicy>, text: string, offset: number, nextOffset?: number) {
  browser.succeeded('browser_artifact', { ...artifactInput, offset }, {
    id: fileId, source: 'generated', format: 'text', text, offset, nextOffset,
  });
}

test('a file-backed batch step records the controls from contiguous artifact pages on the step tab', () => {
  const browser = browserAccessPolicy();
  const click = { tabId, ref };
  browser.succeeded('browser_batch', { steps: [{ name: 'browser_read_page', arguments: { tabId } }] }, {
    complete: true, entries: [{ name: 'browser_read_page', result: fileReceipt }],
  });
  const split = artifactContents.indexOf('message');
  readArtifact(browser, artifactContents.slice(split), split);
  assert.equal(browser.approvalTarget('browser_click', click), undefined);
  readArtifact(browser, artifactContents.slice(0, split), 0, split);
  assert.equal(browser.approvalTarget('browser_click', click), undefined);
  readArtifact(browser, artifactContents.slice(split), split);
  assert.deepEqual(browser.approvalTarget('browser_click', click), { target: 'Send message', action: 'Send or publish' });
  assert.equal(browser.approvalTarget('browser_click', { tabId: 8, ref }), undefined);
});

test('an artifact read cannot add controls without a current receipt from a control reply', () => {
  const browser = browserAccessPolicy();
  const click = { tabId, ref };
  browser.succeeded('browser_extract', { tabId }, fileReceipt);
  readArtifact(browser, artifactContents, 0);
  assert.equal(browser.approvalTarget('browser_click', click), undefined);
  browser.succeeded('browser_read_page', { tabId }, fileReceipt);
  readArtifact(browser, artifactContents, 0);
  assert.equal(browser.approvalTarget('browser_click', click)?.target, 'Send message');
  browser.succeeded('browser_navigate', { tabId }, { tabId, dispatched: true });
  readArtifact(browser, artifactContents, 0);
  assert.equal(browser.approvalTarget('browser_click', click), undefined);
});

for (const [target, action] of targets) {
  test('a shared element records ' + target + ' under its own tab', () => {
    const browser = browserAccessPolicy();
    browser.succeeded('browser_chat_inbox', {}, { messages: [{ tabId, kind: 'element', element: { ref, label: target } }] });
    assert.deepEqual(browser.approvalTarget('browser_click', { tabId, ref }), action ? { target, action } : undefined);
    browser.succeeded('browser_navigate', { tabId }, { tabId, dispatched: true });
    assert.equal(browser.approvalTarget('browser_click', { tabId, ref }), undefined);
  });
}
