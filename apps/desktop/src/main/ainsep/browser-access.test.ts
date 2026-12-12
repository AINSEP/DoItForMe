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
