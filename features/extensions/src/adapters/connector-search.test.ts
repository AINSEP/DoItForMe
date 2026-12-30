import assert from 'node:assert/strict';
import { test } from 'node:test';
import { connectorEntries } from '../core/connector-entries.ts';
import { readConnectorDirectory } from '../core/connector-directory.ts';
import { bindConnectorSearch } from './connector-search.ts';

const offline = async () => assert.fail('unexpected request');
const good = { id: 'fixture', title: 'Fixture', publisher: 'example.com', description: 'A service.', url: 'https://example.com/mcp' };

test('every configured connector entry loads', () => {
  const { listings, problems } = readConnectorDirectory({ entries: connectorEntries });
  assert.deepEqual(problems, []);
  assert.equal(listings.length, connectorEntries.length);
  assert.equal(new Set(listings.map(({ id }) => id)).size, listings.length);
});

test('a bad entry is reported and the others still show', async () => {
  const search = bindConnectorSearch({ fetch: offline, entries: [{ ...good, url: 'http://example.com/mcp' }, good, null] });
  const { listings, problems } = await search({ source: 'directory' });
  assert.deepEqual(listings.map(({ remoteUrl }) => remoteUrl), [good.url]);
  assert.deepEqual(problems, ['Connector entry 1 is not valid: url.', 'Connector entry 3 is not valid: entry.']);
  assert.deepEqual((await search({ source: 'directory', query: 'nothing like it' })).listings, []);
});

test('a registry that cannot be reached is reported as unavailable', async () => {
  const search = bindConnectorSearch({ fetch: async () => new Response(null, { status: 503 }) });
  await assert.rejects(search({ source: 'registry', query: 'docs' }), /\[UNAVAILABLE\] The public MCP registry/u);
});
