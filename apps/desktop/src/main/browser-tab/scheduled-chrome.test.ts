import assert from 'node:assert/strict';
import path from 'node:path';
import test from 'node:test';
import { ToolInputError } from '@jini-ai/core';
import { chromeCatalog } from './scheduled-chrome.ts';
import { bindScheduledChrome, loadBrowserModule } from './wiring.ts';

const bridge = await loadBrowserModule(path.resolve(import.meta.dirname, '../../../../../plugins/agent'));

test('browser bridge exposes the scheduled Chrome MCP launch arguments', () => {
  assert.deepEqual(bridge.chromeArgs, ['--claude-in-chrome-mcp']);
});

test('scheduled Chrome reports a failed availability check and returns control for fallback', async () => {
  const failure = new Error('Chrome unavailable');
  const reports: { operation: string; error: unknown }[] = [];
  const prepare = bindScheduledChrome(bridge, () => { throw failure; }, (event) => reports.push(event));
  const prepared = await prepare({ command: 'claude', appVersion: '1', access: 'read-only', runId: 'job' });
  assert.equal(prepared, undefined);
  assert.deepEqual(reports, [{ operation: 'browser.scheduled_chrome', error: failure }]);
});

for (const access of ['read-only', 'full'] as const) {
  test('scoped Claude in Chrome enforces ' + access + ' at dispatch', async () => {
    const sent: string[] = [];
    const session = bridge.scheduledChrome({
      listTools: async () => ['tabs_create_mcp', 'navigate', 'computer', 'read_page', 'javascript_tool'].map((name) => ({
        name, description: name, inputSchema: { type: 'object', properties: { tabId: { type: 'number' }, url: { type: 'string' },
          action: { type: 'string' }, ref: { type: 'string' } } },
      })),
      callTool: async ({ name }) => {
        sent.push(name);
        const text = name === 'tabs_create_mcp' ? 'Created tab with ID: 42' : 'button Next [ref_1]';
        return { content: [{ type: 'text', text }] };
      },
      close: async () => {},
    }, access, () => new ToolInputError({ message: 'Outside the browser grant' }));
    const catalog = await chromeCatalog(session, 'job', () => true);
    const call = (name: string, input: unknown) => catalog.executor.execute({
      principal: { id: 'desktop-operator', roles: ['owner'] }, run: { id: 'job' }, toolId: 'mcp__scheduled-chrome__' + name, input,
    });
    assert.equal(catalog.descriptors.some(({ id }) => id.endsWith('javascript_tool')), false);
    assert.equal((await call('tabs_create_mcp', {})).status, 'completed');
    assert.equal((await call('navigate', { tabId: 41, url: 'https://example.com' })).status, 'failed');
    assert.equal((await call('navigate', { tabId: 42, url: 'https://example.com/login' })).status, 'failed');
    assert.equal((await call('navigate', { tabId: 42, url: 'https://example.com' })).status, 'completed');
    assert.equal((await call('read_page', { tabId: 42 })).status, 'completed');
    const click = await call('computer', { tabId: 42, action: 'left_click', ref: 'ref_1' });
    assert.equal(click.status, access === 'full' ? 'completed' : 'failed');
    await catalog.release();
    assert.deepEqual(sent, ['tabs_create_mcp', 'navigate', 'read_page', ...(access === 'full' ? ['computer'] : []), 'tabs_close_mcp']);
  });
}
