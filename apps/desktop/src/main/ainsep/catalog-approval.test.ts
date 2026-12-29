import { assertMcpCatalogBudget, assertMcpCatalogBytes, uniqueMcpCatalogTools } from '@difm/contracts';
import type { AskChatApproval } from '@difm/contracts';
import { confirmThroughChat } from './service.ts';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createToolRegistry, createToolRegistrationScope, ToolInputError } from '@jini-ai/core';
import { createToolExecutor } from '@jini-ai/daemon';
import type { RemoteToolDescriptor } from '@jini-ai/mcp/federation';
import { buildFederatedMcpRegistrations, defaultFederationMessages } from '@jini-ai/mcp/federation';
import { prepareBrowserCatalog } from '../../../../../plugins/agent/ainsep/catalog.mts';

const jini = { createToolRegistry, createToolRegistrationScope, ToolInputError, createToolExecutor, buildFederatedMcpRegistrations, defaultFederationMessages };
const catalogBudget = { assertMcpCatalogBudget, assertMcpCatalogBytes, uniqueMcpCatalogTools };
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
      access, runId: run.id, isEnabled: () => true, maySend: () => true, jini, catalogBudget,
      limits: { maxTools: 20, maxResultBytes: 32000, connectTimeoutMs: 1000, callTimeoutMs: 1000 },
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

const cases = [
  ['browser_click', { ref: 'pay' }, true],
  ['browser_click', { ref: 'trash' }, true],
  ['browser_click', { ref: 'send' }, true],
  ['browser_click', { ref: 'publish' }, true],
  ['browser_click', { ref: 'next' }, false],
  ['browser_click', { ref: 'unnamed' }, false],
  ['browser_click', { selector: '#placeOrder' }, true],
  ['browser_click', { label: 'Change account' }, false],
  ['browser_type', { label: 'Send to', text: 'hello' }, false],
  ['browser_press', { label: 'Send', key: 'Enter' }, false],
  ['browser_evaluate', { selector: '#delete', script: 'deleteItem()' }, false],
  ['webmcp_execute', { label: 'Send' }, false],
  ['browser_download', { selector: '#download-post' }, false],
  ['browser_navigate', { url: 'https://example.com/checkout' }, false],
  ['browser_click', { ref: 'found-delete' }, 'Delete draft'],
  ['browser_click', { ref: 'inspected-pay' }, 'Pay invoice'],
  ['browser_click', { ref: 'found-next' }, false],
  ['browser_batch', { steps: [
    { name: 'browser_click', arguments: { tabId: 7, ref: 'next' } },
    { name: 'browser_click', arguments: { tabId: 7, ref: 'inspected-pay' } },
    { name: 'browser_click', arguments: { tabId: 7, ref: 'found-delete' } },
    { name: 'browser_click', arguments: { tabId: 7, ref: 'send' } },
  ] }, 'Pay invoice, Delete draft, Send message'],
  ['browser_batch', { steps: [
    { name: 'browser_click', arguments: { tabId: 7, ref: 'next' } },
    { name: 'browser_click', arguments: { tabId: 8, ref: 'send' } },
    { name: 'browser_type', arguments: { tabId: 7, label: 'Send to', text: 'Delete draft' } },
  ] }, false],
  ['browser_future', { selector: '#details' }, false],
  ['browser_future', { label: 'Publish' }, true],
] as const;

const partialBatch = {
  complete: false,
  entries: [{ name: 'browser_find', result: { tabId: 9, matches: [{ ref: 'partial-send', label: 'Send message' }] } }],
  failedTool: 'browser_click',
  error: 'Stale or unknown element reference.',
  errorDetails: { code: 'STALE_REFERENCE' },
};

function approvalReply(name: string, args: Record<string, unknown>) {
  if (name === 'browser_batch' && args['continueOnError'] === false) {
    return { isError: true, content: [{ type: 'text' as const, text: partialBatch.error }], structuredContent: partialBatch };
  }
  return { content: [], structuredContent: approvalReadResult(name, args) };
}

function approvalReadResult(name: string, args: Record<string, unknown>) {
  switch (name) {
    case 'browser_snapshot':
      return { frames: [{ elements: args['cursor'] ? [{ ref: 'page-two', label: 'Next' }] : [
        { ref: 'pay', accessibleName: 'Buy now' }, { ref: 'trash', label: 'Move to Trash' },
        { ref: 'send', name: 'Send message' }, { ref: 'publish', selector: '#publish' },
        { ref: 'next', label: 'Next' }, { ref: 'unnamed' },
      ] }] };
    case 'browser_find': {
      const best = { ref: 'found-next', label: 'Next' };
      return { tabId: 7, best, matches: [best, { ref: 'found-delete', label: 'Delete draft' }] };
    }
    case 'browser_element':
      return { tabId: 7, element: { tag: 'button', role: 'button', label: 'Pay invoice', disabled: false, manual: false } };
    default:
      return { ok: true };
  }
}

function assertApprovalCard(card: Parameters<AskChatApproval>[0] | undefined, name: string, target: boolean | string) {
  assert.ok(card);
  const detail = card.details?.[0];
  assert.ok(detail);
  assert.equal(card.detailsAreComplete, true);
  assert.equal(card.descriptor.metadata?.title, 'Browser action');
  assert.equal(detail.label, 'Target');
  if (typeof target === 'string') assert.equal(detail.value, target);
  if (name === 'browser_batch') assert.equal(card.danger, true);
}

test('AINSEP asks only for an action with a visible spending, deletion, sending, or publishing target', async () => {
  const names = [...new Set(['browser_snapshot', 'browser_find', 'browser_element', ...cases.map(([name]) => name)])];
  const tools: RemoteToolDescriptor[] = names.map((name) => ({
    name, description: name, inputSchema: { type: 'object', additionalProperties: true },
    annotations: { readOnlyHint: ['browser_snapshot', 'browser_find', 'browser_element'].includes(name), destructiveHint: false },
  }));
  const cards: Parameters<AskChatApproval>[0][] = [];
  const catalog = await prepareBrowserCatalog({
    runId: run.id, isEnabled: () => true, maySend: () => true, jini, catalogBudget,
    limits: { maxTools: 50, maxResultBytes: 32_000, connectTimeoutMs: 1000, callTimeoutMs: 1000 },
    session: {
      listTools: async () => tools, close: async () => {},
      callTool: async ({ name, arguments: args }) => approvalReply(name, args),
    },
    confirmCall: (profile, permits, target) => confirmThroughChat(async (proposal) => {
      cards.push(proposal);
      return true;
    }, profile, permits, undefined, target),
  });
  const call = (name: string, args: object) => {
    const toolId = catalog.descriptors.find(({ id }) => id.endsWith(name))?.id;
    assert.ok(toolId, name);
    return catalog.executor.execute({ principal, run, toolId, input: name === 'browser_batch' ? args : { tabId: 7, ...args } });
  };
  const partial = await call('browser_batch', { continueOnError: false, steps: [
    { name: 'browser_find', arguments: { tabId: 9, query: 'Send message' } },
    { name: 'browser_click', arguments: { tabId: 9, ref: 'unknown' } },
  ] });
  assert.match(JSON.stringify(partial), /"remoteReportedError":true/u);
  assert.equal(cards.length, 0);
  assert.equal((await call('browser_click', { tabId: 9, ref: 'partial-send' })).status, 'completed');
  assert.equal(cards.length, 1);
  assertApprovalCard(cards.at(-1), 'browser_click', 'Send message');

  for (const [name, args, asks] of cases) {
    const before: number = cards.length;
    assert.equal((await call('browser_find', { query: 'draft' })).status, 'completed');
    assert.equal((await call('browser_element', { ref: 'inspected-pay' })).status, 'completed');
    assert.equal((await call('browser_snapshot', {})).status, 'completed');
    assert.equal((await call('browser_snapshot', { cursor: 'page-two' })).status, 'completed');
    assert.equal((await call(name, args)).status, 'completed', name);
    assert.equal(cards.length - before, Number(Boolean(asks)), JSON.stringify({ name, args }));
    if (asks) assertApprovalCard(cards.at(-1), name, asks);
  }
});

const catalogFixture = (tools: RemoteToolDescriptor[]) => prepareBrowserCatalog({
  runId: run.id, isEnabled: () => true, maySend: () => true, jini, catalogBudget,
  limits: { maxTools: 10_000, maxResultBytes: 32000, connectTimeoutMs: 1000, callTimeoutMs: 1000 },
  session: {
    listTools: async () => tools,
    close: async () => {},
    callTool: async () => ({ content: [], structuredContent: { browsers: [] } }),
  },
  confirmCall: () => async () => { throw new Error('Unexpected confirmation'); },
});

test('browser discovery retains a large valid catalog', async () => {
  const tools = Array.from({ length: 513 }, (_, index) => descriptor('fixture_' + index, {}, {}, true));
  assert.equal((await catalogFixture(tools)).descriptors.length, tools.length);
});

test('browser discovery reports a catalog count beyond its budget', async () => {
  const tools = Array.from({ length: 10_001 }, (_, index) => descriptor('fixture_' + index, {}, {}, true));
  await assert.rejects(catalogFixture(tools), {
    code: 'MCP_CATALOG_BUDGET', message: 'MCP catalog exceeds 10000 tools.',
  });
});

test('browser discovery reports a description beyond its budget', async () => {
  const tool = { ...descriptor('fixture', {}, {}, true), description: 'x'.repeat(16_385) };
  await assert.rejects(catalogFixture([tool]), {
    code: 'MCP_CATALOG_BUDGET', message: 'MCP tool description exceeds 16384 characters.',
  });
});

test('browser discovery reports a catalog beyond its serialized budget', async () => {
  const tools = Array.from({ length: 400 }, (_, index) => ({
    ...descriptor('fixture_' + index, {}, {}, true), description: 'é'.repeat(16_384),
  }));
  await assert.rejects(catalogFixture(tools), {
    code: 'MCP_CATALOG_BUDGET', message: 'MCP catalog exceeds 10485760 serialized bytes.',
  });
});

/** One browser click that needs a card, with what the assistant is told and what the run records. */
async function reviewedClick(answer: (input: { proposal: Parameters<AskChatApproval>[0]; run: AbortController; browser: (id: string) => void }) => boolean) {
  const run = new AbortController();
  let browser = 'first';
  let decision: string | undefined;
  const confirm = confirmThroughChat(async (proposal) => answer({ proposal, run, browser: (id) => { browser = id; } }),
    () => browser, () => true);
  const result = await confirm({ context: { signal: run.signal,
    onApprovalStateChange: (state: { pending: boolean; decision?: string }) => { if (!state.pending) decision = state.decision; } },
    request: { remoteName: 'browser_click', arguments: { tabId: 7 } } } as never);
  return { result, decision };
}

const clickCases: { name: string; answer: Parameters<typeof reviewedClick>[0]; reason: string; decision: string }[] = [
  { name: 'declined', answer: ({ proposal }) => { proposal.refused?.('declined'); return false; }, reason: 'declined', decision: 'declined' },
  { name: 'expired', answer: ({ proposal }) => { proposal.refused?.('expired'); return false; }, reason: 'expired', decision: 'expired' },
  { name: 'approved after the run stopped', answer: ({ run }) => { run.abort(); return true; }, reason: 'stopped', decision: 'abandoned' },
  { name: 'left unanswered when the run stopped', answer: ({ run }) => { run.abort(); return false; }, reason: 'stopped', decision: 'abandoned' },
  { name: 'approved after the browser changed', answer: ({ browser }) => { browser('second'); return true; }, reason: 'browser-changed', decision: 'abandoned' },
];
for (const { name, answer, reason, decision } of clickCases) {
  test('an AINSEP action ' + name + ' does not run and says why', async () => {
    assert.deepEqual(await reviewedClick(answer), { result: { confirmed: false, result: { cancelled: true, reason } }, decision });
  });
}
