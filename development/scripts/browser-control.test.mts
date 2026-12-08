import assert from 'node:assert/strict';
import test from 'node:test';
import { resolveBrowserControl } from '../../packages/contracts/src/browser-control.ts';

for (const engine of ['claude', 'codex']) {
  const native = engine === 'claude' ? 'claude-in-chrome' : 'codex-browser';
  const available = { engine, ainsepConnected: true, claudeInChromeAvailable: true,
    codexBrowserAvailable: true, playwrightAvailable: true };
  test(`${engine}: AINSEP wins over every fallback`, () => {
    assert.equal(resolveBrowserControl(available), 'ainsep');
  });
  test(`${engine}: only its own engine companion wins over Playwright`, () => {
    assert.equal(resolveBrowserControl({ ...available, ainsepConnected: false }), native);
  });
  const noNative = { ...available, ainsepConnected: false, claudeInChromeAvailable: engine !== 'claude', codexBrowserAvailable: engine !== 'codex' };
  test(`${engine}: Playwright is last and does not use the other engine's companion`, () => {
    assert.equal(resolveBrowserControl(noNative), 'playwright');
  });
  test(`${engine}: explicitly unavailable when no eligible provider is left`, () => {
    assert.equal(resolveBrowserControl({ ...noNative, playwrightAvailable: false }), 'none');
  });
}
