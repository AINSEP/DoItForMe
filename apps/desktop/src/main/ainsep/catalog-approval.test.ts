import { confirmThroughChat } from './service.ts';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createToolRegistry, createToolRegistrationScope, ToolInputError } from '@jini-ai/core';
import { createToolExecutor } from '@jini-ai/daemon';
import type { RemoteToolDescriptor } from '@jini-ai/mcp/federation';
import { buildFederatedMcpRegistrations, defaultFederationMessages } from '@jini-ai/mcp/federation';
import { prepareBrowserCatalog } from '../../../../../plugins/agent/ainsep/catalog.mts';

const jini = { createToolRegistry, createToolRegistrationScope, ToolInputError, createToolExecutor, buildFederatedMcpRegistrations, defaultFederationMessages };
const run = { id: 'fixture-browser-run' };
const principal = { id: 'desktop-operator', roles: ['owner'] };
const descriptor = (name: string, properties: Record<string, { type: string }>, example: Record<string, unknown>, readOnlyHint: boolean): RemoteToolDescriptor => ({
  name, description: name,
  inputSchema: { type: 'object', properties, required: Object.keys(properties), additionalProperties: false, examples: [example] },
  annotations: { readOnlyHint, destructiveHint: false },
});

for (const access of ['read-only', 'full', 'none'] as const) {
  test('AINSEP ' + access + ' at the federated dispatcher', async () => {
    const dispatched: string[] = [];
    const tools = [
      descriptor('browser_open', { url: { type: 'string' } }, { url: 'https://example.com/' }, false),
      descriptor('browser_snapshot', { tabId: { type: 'number' } }, { tabId: 7 }, true),
      descriptor('browser_click', { tabId: { type: 'number' }, ref: { type: 'string' } }, { tabId: 7, ref: 'e1' }, false),
    ];
    const catalog = await prepareBrowserCatalog({
      access, runId: run.id, isEnabled: () => true, maySend: () => true, jini,
      limits: { maxResultBytes: 32000, connectTimeoutMs: 1000, callTimeoutMs: 1000 },
      session: {
        listTools: async () => tools,
        close: async () => {},
        callTool: async ({ name }) => {
          dispatched.push(name);
          if (name === 'browser_snapshot') return { content: [], structuredContent: { frames: [{ elements: [{ ref: 'e1', label: 'Next' }] }] } };
          return { content: [], structuredContent: name === 'browser_open' ? { tabId: 7, opened: true, shared: true } : { ok: true } };
        },
      },
      confirmCall: (profile, permits) => confirmThroughChat(async () => {
        assert.fail('Scheduled grants must never ask in chat');
      }, profile, permits, access),
    });
    if (access === 'none') {
      assert.deepEqual(catalog.descriptors, []);
      assert.deepEqual(dispatched, []);
      return;
    }
    const id = (name: string) => catalog.descriptors.find(({ id }) => id.endsWith(name))?.id;
    const call = (toolId: string | undefined, input: unknown) => {
      assert.ok(toolId);
      return catalog.executor.execute({ principal, run, toolId, input });
    };
    assert.equal((await call(id('browser_open'), { url: 'https://example.com/' })).status, 'completed');
    assert.equal((await call(id('browser_snapshot'), { tabId: 7 })).status, 'completed');
    const click = id('browser_click');
    if (access === 'read-only') {
      const refused = await call(click, { tabId: 7, ref: 'e1' });
      assert.equal(refused.status, 'failed');
      assert.equal(refused.errorKind, 'validation');
      assert.match(JSON.stringify(refused), /Read-only browser access/u);
      assert.deepEqual(dispatched, ['browser_open', 'browser_snapshot']);
    } else {
      assert.equal((await call(click, { tabId: 7, ref: 'e1' })).status, 'completed');
      assert.deepEqual(dispatched, ['browser_open', 'browser_snapshot', 'browser_click']);
    }
  });
}

test('a 300-tool browser catalog is fully discovered and access still filters it', async () => {
  const limits = { maxResultBytes: 32000, connectTimeoutMs: 1000, callTimeoutMs: 1000 };
  const tools = Array.from({ length: 300 }, (_, index) => descriptor(`fixture_browser_${index}`,
    { value: { type: 'string' } }, { value: `v${index}` }, true));
  const prepare = (access: 'read-only' | 'full' | 'none' | undefined, items: RemoteToolDescriptor[]) => prepareBrowserCatalog({
    access, runId: run.id, isEnabled: () => true, maySend: () => true, jini, limits,
    session: {
      listTools: async () => items,
      close: async () => {},
      callTool: async () => ({ content: [], structuredContent: { browsers: [] } }),
    },
    confirmCall: (profile, permits) => confirmThroughChat(async () => {
      assert.fail('Scheduled grants must never ask in chat');
    }, profile, permits, access),
  });
  assert.equal((await prepare(undefined, tools)).descriptors.length, 300);
  assert.equal((await prepare('full', tools)).descriptors.length, 0);
  const known = [descriptor('browser_open', { url: { type: 'string' } }, { url: 'https://example.com/' }, false),
    descriptor('browser_snapshot', { tabId: { type: 'number' } }, { tabId: 7 }, true),
    descriptor('browser_list_tabs', {}, {}, true)];
  const readOnly = await prepare('read-only', [...tools.slice(0, 297), ...known]);
  assert.equal(readOnly.descriptors.length, 3);
});
