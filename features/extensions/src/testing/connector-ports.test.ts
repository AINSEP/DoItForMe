import assert from 'node:assert/strict';
import { it } from 'node:test';
import type { McpSourceInput, McpSourceView } from '@difm/contracts';
import { createConnectorPorts } from '../react/connector-ports.ts';
import { movedIntegrationHash } from '../react/Integrations.tsx';
import type { IntegrationActions } from '../react/ui-actions.ts';

const entry = { id: 'directory:example', name: 'example', publisher: 'Example', title: 'Example', description: 'An example.', version: '1',
  transport: 'remote', remoteUrl: 'https://mcp.example.com/mcp', auth: 'oauth', requiredHeaders: [], verifiedPublisher: true, source: 'curated' } as const;

function store({ signInFails = false, agree = true } = {}) {
  const sources: McpSourceView[] = [];
  const added: McpSourceInput[] = [];
  const signIns: string[] = [];
  const messages: string[] = [];
  const asked: string[] = [];
  const bridge = {
    list: async () => [...sources],
    runSearch: async () => ({ listings: [entry], nextCursor: null, problems: [] }),
    runAdd: async (input: McpSourceInput) => {
      added.push(input);
      if (input.transport !== 'http') return;
      sources.push({ id: `source-${added.length}`, label: input.label, transport: 'http', url: input.url, status: 'sign-in-required', tools: [] } as unknown as McpSourceView);
    },
    runSignIn: async ({ id }: { id: string }) => {
      signIns.push(id);
      if (signInFails) throw new Error('The server refused the sign-in.');
      const at = sources.findIndex((source) => source.id === id);
      sources[at] = { ...sources[at]!, status: 'ready' };
    },
    runRemove: async ({ id }: { id: string }) => { sources.splice(sources.findIndex((source) => source.id === id), 1); },
  } as unknown as IntegrationActions;
  const ports = createConnectorPorts({ bridge, report: (message) => { messages.push(message); },
    confirmRemove: async ({ label }) => { asked.push(label); return agree; } });
  return { ...ports, added, signIns, messages, asked };
}

it('adds a directory card to the server store, signs in, and matches it to the card', async () => {
  const { installer, added, signIns } = store();
  assert.deepEqual(await installer.connect({ listing: entry }), { status: 'connected', serverId: 'source-1' });
  assert.deepEqual(added, [{ transport: 'http', url: entry.remoteUrl, label: 'Example' }]);
  assert.deepEqual(signIns, ['source-1']);
  assert.equal((await installer.list())[0]?.listingId, entry.id);
});

it('adds a pasted address to the server store once', async () => {
  const { installer, added } = store();
  await installer.connect({ url: 'https://tools.example.org/mcp' });
  await installer.connect({ url: 'https://tools.example.org/mcp' });
  assert.deepEqual(added.map((input) => input.transport === 'http' && input.url), ['https://tools.example.org/mcp']);
});

it('signs in to a pasted address that requires it, and reports needs_auth when that fails', async () => {
  const { installer, signIns, messages } = store({ signInFails: true });
  const result = await installer.connect({ url: 'https://tools.example.org/mcp' });
  assert.equal(result.status, 'needs_auth');
  assert.deepEqual(signIns, ['source-1']);
  assert.deepEqual(messages.map(Boolean), [false, true], 'clears the old message, then shows one reason');
  assert.equal((await installer.list())[0]?.status, 'needs_auth');
});

it('asks before a card removes a server, and keeps it when the answer is no', async () => {
  for (const agree of [false, true]) {
    const { installer, asked } = store({ agree });
    await installer.connect({ listing: entry });
    await installer.disconnect('source-1');
    assert.deepEqual(asked, ['Example']);
    assert.equal((await installer.list()).length, agree ? 0 : 1);
  }
});

it('refuses an address that is not https without saving anything', async () => {
  const { installer, added } = store();
  await assert.rejects(installer.connect({ url: 'http://tools.example.org/mcp' }), { code: 'CONNECTOR_INVALID_URL' });
  assert.deepEqual(added, []);
});

it('sends old links to the moved tabs to the Connectors page', () => {
  assert.equal(movedIntegrationHash('#/integrations?tab=external-mcp'), '#/connectors?tab=external-mcp');
  assert.equal(movedIntegrationHash('#/integrations?tab=always-allow'), '#/connectors?tab=always-allow');
  assert.equal(movedIntegrationHash('#/integrations?tab=webhooks'), undefined);
  assert.equal(movedIntegrationHash('#/integrations'), undefined);
});
