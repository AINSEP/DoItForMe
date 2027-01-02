import assert from 'node:assert/strict';
import test from 'node:test';
import { failureText } from '../react/failures.ts';

const shown = (message: string) => failureText(new Error(message));

test('an MCP server problem keeps its own words and code', () => {
  assert.equal(shown('The connector was not saved.'), 'The connector was not saved.');
  assert.equal(failureText(Object.assign(new Error('This DIFM tab is no longer connected.'), { code: 'DIFM_NO_TAB' })),
    '[DIFM_NO_TAB] This DIFM tab is no longer connected.');
  assert.doesNotMatch(shown('Ask owner@example.org for access.'), /owner@example\.org/u);
});

test('raw exceptions and internal operation names do not reach the connectors page', (context) => {
  context.mock.method(console, 'warn', () => {});
  assert.equal(shown("Error invoking remote method 'difm:mcp:list': TypeError: fetch failed"), 'Could not connect. Check your connection and try again.');
  assert.equal(shown("Cannot read properties of undefined (reading 'id')"), 'The MCP server operation could not finish.');
  assert.equal(shown('[DIFM_INPUT] Cannot run operation mcp.add. Choose a web address.'), 'Choose a web address.');
});
